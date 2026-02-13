import { Injectable, OnModuleInit, OnApplicationShutdown, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Kafka, Consumer, EachMessagePayload, TopicPartitionOffsetAndMetadata } from 'kafkajs';
import { ClickHouseService } from '../../config/clickhouse.config';
import { EventsProducer } from './events.producer';
import { TracingService, Span } from '../../common/tracing/tracing.service';
import * as fs from 'fs/promises';
import * as path from 'path';

interface PlaybackEvent {
  event_id: string;
  user_id: string;
  video_id: string;
  session_id: string;
  event_type: string;
  position_index: number;
  impression_timestamp: string;
  scroll_speed_ms?: number;
  device_type: string;
  network_type: string;
  geo_location?: string;
  time_of_day: number;
  day_of_week: number;
}

@Injectable()
export class EventsConsumer implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(EventsConsumer.name);
  private kafka: Kafka;
  private consumer: Consumer;
  private eventBuffer: PlaybackEvent[] = [];
  private flushInterval: NodeJS.Timeout;
  private readonly BUFFER_SIZE: number;
  private readonly FLUSH_INTERVAL_MS: number;
  private readonly TOPIC_VIDEO_EVENTS: string;
  private readonly DLQ_TOPIC: string;
  private readonly DLQ_ENABLED: boolean;
  private readonly MAX_MESSAGE_RETRIES: number;

  // ✅ FIX #4: Graceful shutdown flag
  private isShuttingDown = false;

  // ✅ FIX #3: For manual offset commit
  private pendingOffsets: TopicPartitionOffsetAndMetadata[] = [];

  // ✅ FIX #2: For poison pill detection
  private messageRetries = new Map<string, number>();

  // ✅ TRACING: Track traceIds for buffered events
  private bufferTraceIds: string[] = [];

  constructor(
    private configService: ConfigService,
    private clickhouseService: ClickHouseService,
    private eventsProducer: EventsProducer,
    private tracingService: TracingService,
  ) {
    const brokers = this.configService.get<string>('KAFKA_BROKER', 'localhost:9092').split(',');
    const clientId = this.configService.get<string>('KAFKA_CLIENT_ID', 'video-recommendation-service');
    const groupId = this.configService.get<string>('KAFKA_GROUP_ID', 'recommendation-consumer-group');

    this.BUFFER_SIZE = parseInt(this.configService.get<string>('EVENT_BUFFER_SIZE', '1000'));
    this.FLUSH_INTERVAL_MS = parseInt(this.configService.get<string>('EVENT_FLUSH_INTERVAL_MS', '5000'));
    this.TOPIC_VIDEO_EVENTS = this.configService.get<string>('KAFKA_TOPIC_VIDEO_EVENTS', 'video-events');
    this.DLQ_TOPIC = `${this.TOPIC_VIDEO_EVENTS}-dlq`;
    this.DLQ_ENABLED = this.configService.get<string>('KAFKA_DLQ_ENABLED', 'true') === 'true';
    this.MAX_MESSAGE_RETRIES = parseInt(this.configService.get<string>('KAFKA_MAX_MESSAGE_RETRIES', '3'));

    this.kafka = new Kafka({
      clientId,
      brokers,
      retry: {
        initialRetryTime: 100,
        retries: 8,
        multiplier: 2,
        maxRetryTime: 30000,
      },
    });

    // ✅ FIX #3: Configure consumer for manual offset control
    this.consumer = this.kafka.consumer({
      groupId,
      sessionTimeout: 30000,
      heartbeatInterval: 3000,
      maxBytesPerPartition: 1048576, // 1MB
    });
  }

  async onModuleInit() {
    try {
      await this.consumer.connect();
      this.logger.log('✅ Kafka consumer connected');

      await this.consumer.subscribe({
        topic: this.TOPIC_VIDEO_EVENTS,
        fromBeginning: false,
      });

      await this.consumer.run({
        autoCommitInterval: null, // ✅ No auto-commit
        eachMessage: async (payload: EachMessagePayload) => {
          await this.handleMessage(payload);
        },
      });

      // Start periodic flush
      this.flushInterval = setInterval(() => {
        this.flushBuffer().catch((error) => {
          this.logger.error(`Periodic flush failed: ${error.message}`);
        });
      }, this.FLUSH_INTERVAL_MS);

      this.logger.log(`✅ Kafka consumer started listening to topic: ${this.TOPIC_VIDEO_EVENTS}`);
    } catch (error) {
      this.logger.error(`Failed to start Kafka consumer: ${error.message}`);
      throw error;
    }
  }

  /**
   * ✅ FIX #4: Graceful shutdown implementation
   */
  async onApplicationShutdown(signal?: string): Promise<void> {
    this.logger.warn(`⚠️ Received shutdown signal: ${signal}`);
    this.isShuttingDown = true;

    try {
      // 1. Pause consumer to stop accepting new messages
      this.logger.log('1. Pausing consumer...');
      await this.consumer.pause([{ topic: this.TOPIC_VIDEO_EVENTS }]);

      // 2. Stop periodic flush
      if (this.flushInterval) {
        clearInterval(this.flushInterval);
      }

      // 3. Wait for in-flight processing to complete
      this.logger.log('2. Waiting for in-flight messages (2s)...');
      await new Promise(resolve => setTimeout(resolve, 2000));

      // 4. Flush remaining buffer
      this.logger.log('3. Flushing remaining buffer...');
      await this.flushBuffer();

      // 5. Disconnect consumer
      this.logger.log('4. Disconnecting consumer...');
      await this.consumer.disconnect();

      this.logger.log('✅ Graceful shutdown completed');
    } catch (error) {
      this.logger.error(`Error during shutdown: ${error.message}`);
      throw error;
    }
  }

  private async handleMessage(payload: EachMessagePayload): Promise<void> {
    // ✅ FIX #4: Skip processing if shutting down
    if (this.isShuttingDown) {
      this.logger.warn('Skipping message - shutdown in progress');
      return;
    }

    const { topic, partition, message } = payload;
    const messageKey = `${topic}-${partition}-${message.offset}`;

    // ✅ TRACING: Extract trace context from Kafka message headers
    const traceContext = this.tracingService.extractFromKafkaHeaders(
      message.headers as Record<string, Buffer | string | undefined>,
    );
    const traceId = traceContext?.traceId || this.tracingService.generateTraceId();
    const parentSpanId = traceContext?.spanId;

    // Start a consumer span (child of producer span)
    const span: Span = this.tracingService.startSpan(
      traceId,
      'kafka.consume',
      parentSpanId,
      {
        'messaging.system': 'kafka',
        'messaging.source': topic,
        'messaging.operation': 'receive',
        'messaging.kafka.partition': partition,
        'messaging.kafka.offset': message.offset,
      },
    );

    try {
      const event: PlaybackEvent = JSON.parse(message.value?.toString() || '{}');

      // Validate required fields
      if (!event.event_id || !event.user_id || !event.video_id) {
        this.logger.warn(`[TRACE:${traceId}] Invalid event received, sending to DLQ`);
        this.tracingService.addSpanEvent(span, 'validation_failed', {
          reason: 'missing required fields',
        });
        await this.sendToDLQ(message, 'Invalid event schema: missing required fields', traceId);
        this.tracingService.endSpan(span, 'ERROR', 'Invalid event schema');
        return;
      }

      this.tracingService.addSpanAttributes(span, {
        'event.id': event.event_id,
        'event.type': event.event_type,
        'event.user_id': event.user_id,
        'event.video_id': event.video_id,
        'event.session_id': event.session_id,
      });

      this.logger.debug(
        `[TRACE:${traceId}] Received event: ${event.event_id} from ${topic}[${partition}] @ offset ${message.offset}`,
      );

      // Add to buffer
      this.eventBuffer.push(event);
      this.bufferTraceIds.push(traceId);

      // ✅ FIX #3: Track offset for later commit (AFTER successful persist)
      this.pendingOffsets.push({
        topic,
        partition,
        offset: (parseInt(message.offset) + 1).toString(),
      });

      // ✅ Clear retry count on success
      this.messageRetries.delete(messageKey);

      this.tracingService.addSpanEvent(span, 'buffered', {
        bufferSize: this.eventBuffer.length,
        bufferCapacity: this.BUFFER_SIZE,
      });
      this.tracingService.endSpan(span, 'OK');

      // Flush if buffer is full
      if (this.eventBuffer.length >= this.BUFFER_SIZE) {
        await this.flushBuffer();
      }
    } catch (error) {
      // ✅ FIX #2: Poison pill detection
      const retryCount = this.messageRetries.get(messageKey) || 0;

      if (retryCount >= this.MAX_MESSAGE_RETRIES) {
        this.logger.error(
          `[TRACE:${traceId}] ❌ Poison pill detected (retries: ${retryCount}): offset ${message.offset}`
        );

        this.tracingService.addSpanEvent(span, 'poison_pill_detected', {
          retryCount,
          offset: message.offset,
        });

        // Send to DLQ and skip
        await this.sendToDLQ(message, `Poison pill after ${retryCount} retries: ${error.message}`, traceId);

        // Clean up and move on
        this.messageRetries.delete(messageKey);
        this.tracingService.endSpan(span, 'ERROR', `Poison pill: ${error.message}`);
        return;
      }

      // Increment retry count
      this.messageRetries.set(messageKey, retryCount + 1);
      this.logger.warn(
        `[TRACE:${traceId}] Retry ${retryCount + 1}/${this.MAX_MESSAGE_RETRIES} for message at offset ${message.offset}: ${error.message}`
      );

      this.tracingService.endSpan(span, 'ERROR', error.message);
      throw error; // Let Kafka retry
    }
  }

  /**
   * ✅ FIX #3: Flush buffer và commit offsets ONLY after successful persist
   */
  private async flushBuffer(): Promise<void> {
    if (this.eventBuffer.length === 0) {
      return;
    }

    const eventsToFlush = [...this.eventBuffer];
    const offsetsToCommit = [...this.pendingOffsets];
    const traceIds = [...this.bufferTraceIds];

    // Clear buffers immediately to accept new events
    this.eventBuffer = [];
    this.pendingOffsets = [];
    this.bufferTraceIds = [];

    // ✅ TRACING: Create a flush span
    const flushTraceId = traceIds[0] || this.tracingService.generateTraceId();
    const flushSpan: Span = this.tracingService.startSpan(
      flushTraceId,
      'clickhouse.batch_insert',
      undefined,
      {
        'db.system': 'clickhouse',
        'db.operation': 'insert',
        'db.table': 'playback_events',
        'batch.size': eventsToFlush.length,
        'batch.unique_traces': new Set(traceIds).size,
      },
    );

    try {
      // Transform events for ClickHouse
      const clickhouseEvents = eventsToFlush.map((event) => {
        let timestamp = event.impression_timestamp;
        if (timestamp.endsWith('Z')) {
          timestamp = timestamp.slice(0, -1).replace('T', ' ');
        }

        return {
          event_id: event.event_id,
          user_id: event.user_id,
          video_id: event.video_id,
          session_id: event.session_id,
          event_type: event.event_type,
          position_index: event.position_index,
          impression_timestamp: timestamp,
          scroll_speed_ms: event.scroll_speed_ms || 0,
          device_type: event.device_type,
          network_type: event.network_type,
          geo_location: event.geo_location || '',
          time_of_day: event.time_of_day,
          day_of_week: event.day_of_week,
        };
      });

      // Insert to ClickHouse
      this.tracingService.addSpanEvent(flushSpan, 'clickhouse_insert_start');
      await this.clickhouseService.insert('playback_events', clickhouseEvents);
      this.tracingService.addSpanEvent(flushSpan, 'clickhouse_insert_complete');

      // ✅ FIX #3: Commit offsets ONLY after successful insert
      if (offsetsToCommit.length > 0) {
        this.tracingService.addSpanEvent(flushSpan, 'kafka_commit_start');
        await this.consumer.commitOffsets(offsetsToCommit);
        this.tracingService.addSpanEvent(flushSpan, 'kafka_commit_complete');
      }

      this.tracingService.endSpan(flushSpan, 'OK');

      this.logger.log(
        `[TRACE:${flushTraceId}] ✅ Successfully flushed ${eventsToFlush.length} events and committed ${offsetsToCommit.length} offsets`
      );
    } catch (error) {
      this.tracingService.endSpan(flushSpan, 'ERROR', error.message);
      this.logger.error(
        `[TRACE:${flushTraceId}] ❌ Failed to flush buffer: ${error.message}`,
      );

      // ✅ FIX #2: Save to Dead Letter Queue (file-based persistence)
      if (this.DLQ_ENABLED) {
        await this.saveToDLQFile(eventsToFlush);
      }

      // Re-add to buffer for next retry (with limit to prevent memory leak)
      this.eventBuffer.unshift(...eventsToFlush);
      this.pendingOffsets.unshift(...offsetsToCommit);
      this.bufferTraceIds.unshift(...traceIds);

      // ✅ Prevent memory overflow
      if (this.eventBuffer.length > this.BUFFER_SIZE * 3) {
        const overflow = this.eventBuffer.length - this.BUFFER_SIZE;
        this.logger.error(`⚠️ Buffer overflow: dropping ${overflow} oldest events`);

        // Save dropped events to DLQ before removing
        const droppedEvents = this.eventBuffer.slice(0, overflow);
        if (this.DLQ_ENABLED) {
          await this.saveToDLQFile(droppedEvents);
        }

        this.eventBuffer = this.eventBuffer.slice(-this.BUFFER_SIZE);
        this.pendingOffsets = this.pendingOffsets.slice(-this.BUFFER_SIZE);
        this.bufferTraceIds = this.bufferTraceIds.slice(-this.BUFFER_SIZE);
      }
    }
  }

  /**
   * ✅ FIX #2: Send failed message to DLQ Kafka topic
   */
  private async sendToDLQ(message: any, reason: string, traceId?: string): Promise<void> {
    if (!this.DLQ_ENABLED) {
      return;
    }

    const dlqTraceId = traceId || this.tracingService.generateTraceId();
    const dlqSpan: Span = this.tracingService.startSpan(
      dlqTraceId,
      'dlq.send',
      undefined,
      {
        'dlq.reason': reason,
        'dlq.destination': this.DLQ_TOPIC,
      },
    );

    try {
      await this.eventsProducer.sendEvent(
        this.DLQ_TOPIC,
        {
          original_message: message.value?.toString(),
          error_reason: reason,
          timestamp: new Date().toISOString(),
          partition: message.partition,
          offset: message.offset,
          traceId: dlqTraceId, // ✅ Include traceId in DLQ payload for debugging
        },
        undefined,
        dlqTraceId,
      );
      this.tracingService.endSpan(dlqSpan, 'OK');
      this.logger.warn(`[TRACE:${dlqTraceId}] ⚠️ Message sent to DLQ topic: ${reason}`);
    } catch (error) {
      this.tracingService.endSpan(dlqSpan, 'ERROR', error.message);
      this.logger.error(`[TRACE:${dlqTraceId}] Failed to send to DLQ topic: ${error.message}`);
      // Fallback to file-based DLQ
      await this.saveToDLQFile([{
        original_message: message.value?.toString(),
        error_reason: reason,
        timestamp: new Date().toISOString(),
        traceId: dlqTraceId,
      }]);
    }
  }

  /**
   * ✅ FIX #2: Save events to file-based Dead Letter Queue
   */
  private async saveToDLQFile(events: any[]): Promise<void> {
    try {
      const dlqPath = path.join(process.cwd(), 'dlq');
      await fs.mkdir(dlqPath, { recursive: true });

      const filename = `dlq-${Date.now()}.json`;
      await fs.writeFile(
        path.join(dlqPath, filename),
        JSON.stringify(events, null, 2)
      );

      this.logger.warn(`⚠️ Saved ${events.length} events to DLQ file: ${filename}`);
    } catch (err) {
      this.logger.error(`Failed to save to DLQ file: ${err.message}`);
    }
  }

  getBufferSize(): number {
    return this.eventBuffer.length;
  }
}
