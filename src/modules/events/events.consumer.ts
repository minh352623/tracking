import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Kafka, Consumer, EachMessagePayload } from 'kafkajs';
import { ClickHouseService } from '../../config/clickhouse.config';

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
export class EventsConsumer implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EventsConsumer.name);
  private kafka: Kafka;
  private consumer: Consumer;
  private eventBuffer: PlaybackEvent[] = [];
  private flushInterval: NodeJS.Timeout;
  private readonly BUFFER_SIZE: number;
  private readonly FLUSH_INTERVAL_MS: number;
  private readonly TOPIC_VIDEO_EVENTS: string;

  constructor(
    private configService: ConfigService,
    private clickhouseService: ClickHouseService,
  ) {
    const brokers = this.configService.get<string>('KAFKA_BROKER', 'localhost:9092').split(',');
    const clientId = this.configService.get<string>('KAFKA_CLIENT_ID', 'video-recommendation-service');
    const groupId = this.configService.get<string>('KAFKA_GROUP_ID', 'recommendation-consumer-group');

    this.BUFFER_SIZE = this.configService.get<number>('EVENT_BUFFER_SIZE', 1000);
    this.FLUSH_INTERVAL_MS = this.configService.get<number>('EVENT_FLUSH_INTERVAL_MS', 5000);
    this.TOPIC_VIDEO_EVENTS = this.configService.get<string>('KAFKA_TOPIC_VIDEO_EVENTS', 'video-events');

    this.kafka = new Kafka({
      clientId,
      brokers,
      retry: {
        initialRetryTime: 100,
        retries: 8,
      },
    });

    this.consumer = this.kafka.consumer({
      groupId,
      sessionTimeout: 30000,
      heartbeatInterval: 3000,
    });
  }

  async onModuleInit() {
    try {
      await this.consumer.connect();
      this.logger.log('Kafka consumer connected');

      await this.consumer.subscribe({
        topic: this.TOPIC_VIDEO_EVENTS,
        fromBeginning: false,
      });

      await this.consumer.run({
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

      this.logger.log(`Kafka consumer started listening to topic: ${this.TOPIC_VIDEO_EVENTS}`);
    } catch (error) {
      this.logger.error(`Failed to start Kafka consumer: ${error.message}`);
      throw error;
    }
  }

  async onModuleDestroy() {
    try {
      if (this.flushInterval) {
        clearInterval(this.flushInterval);
      }

      // Flush remaining events before shutdown
      await this.flushBuffer();

      await this.consumer.disconnect();
      this.logger.log('Kafka consumer disconnected');
    } catch (error) {
      this.logger.error(`Error disconnecting Kafka consumer: ${error.message}`);
    }
  }

  private async handleMessage(payload: EachMessagePayload): Promise<void> {
    const { topic, partition, message } = payload;

    try {
      const event: PlaybackEvent = JSON.parse(message.value?.toString() || '{}');

      // Validate required fields
      if (!event.event_id || !event.user_id || !event.video_id) {
        this.logger.warn(`Invalid event received: ${message.value?.toString()}`);
        return;
      }

      this.logger.debug(
        `Received event: ${event.event_id} from ${topic}[${partition}] @ offset ${message.offset}`,
      );

      // Add to buffer
      this.eventBuffer.push(event);

      // Flush if buffer is full
      if (this.eventBuffer.length >= this.BUFFER_SIZE) {
        await this.flushBuffer();
      }
    } catch (error) {
      this.logger.error(`Error processing message: ${error.message}`, error.stack);
    }
  }

  private async flushBuffer(): Promise<void> {
    if (this.eventBuffer.length === 0) {
      return;
    }

    const eventsToFlush = [...this.eventBuffer];
    this.eventBuffer = [];

    try {
      // Transform events for ClickHouse
      const clickhouseEvents = eventsToFlush.map((event) => {
        // Convert ISO8601 to ClickHouse DateTime64 format
        // Remove 'Z' suffix and convert to format: YYYY-MM-DD HH:MM:SS.mmm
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

      await this.clickhouseService.insert('playback_events', clickhouseEvents);

      this.logger.log(`Successfully flushed ${eventsToFlush.length} events to ClickHouse`);
    } catch (error) {
      this.logger.error(`Failed to flush buffer to ClickHouse: ${error.message}`);

      // Re-add events to buffer for retry
      this.eventBuffer.unshift(...eventsToFlush);

      // Limit buffer size to prevent memory issues
      if (this.eventBuffer.length > this.BUFFER_SIZE * 3) {
        this.logger.error(`Buffer overflow detected, dropping ${this.eventBuffer.length - this.BUFFER_SIZE} events`);
        this.eventBuffer = this.eventBuffer.slice(0, this.BUFFER_SIZE);
      }
    }
  }

  getBufferSize(): number {
    return this.eventBuffer.length;
  }
}
