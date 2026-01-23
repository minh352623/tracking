# 🛠️ IMPLEMENTATION GUIDE: Production Fixes

## 📦 Dependencies Cần Cài Đặt

```bash
# Circuit Breaker
npm install opossum
npm install --save-dev @types/opossum

# Health Checks & Monitoring
npm install @nestjs/terminus prom-client

# Rate Limiting
npm install @nestjs/throttler

# Better Logging
npm install winston winston-daily-rotate-file

# Date Handling
npm install date-fns

# Validation
# (Already have class-validator, class-transformer)
```

---

## 🔧 Quick Fixes - Có thể apply ngay

### 1. Fix Producer Reconnection

**File**: `src/modules/events/events.producer.ts`

```typescript
import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Kafka, Producer, ProducerRecord, RecordMetadata } from 'kafkajs';

@Injectable()
export class EventsProducer implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EventsProducer.name);
  private kafka: Kafka;
  private producer: Producer;
  private isConnected = false;
  private reconnectAttempts = 0;
  private readonly MAX_RECONNECT_ATTEMPTS = 10;

  constructor(private configService: ConfigService) {
    const brokers = this.configService.get<string>('KAFKA_BROKER', 'localhost:9092').split(',');
    const clientId = this.configService.get<string>('KAFKA_CLIENT_ID', 'video-recommendation-service');

    this.kafka = new Kafka({
      clientId,
      brokers,
      retry: {
        initialRetryTime: 100,
        retries: 8,
        multiplier: 2,
        maxRetryTime: 30000,
      },
      connectionTimeout: 10000,
      requestTimeout: 30000,
    });

    this.producer = this.kafka.producer({
      allowAutoTopicCreation: this.configService.get<boolean>('KAFKA_ALLOW_AUTO_TOPIC_CREATION', false),
      transactionTimeout: this.configService.get<number>('KAFKA_TRANSACTION_TIMEOUT', 30000),
      maxInFlightRequests: 5,
      idempotent: true, // ✅ Prevent duplicates
      compression: this.configService.get<any>('KAFKA_COMPRESSION_TYPE', 'gzip'),
    });
  }

  async onModuleInit() {
    await this.connectWithRetry();
    this.setupEventHandlers();
  }

  private async connectWithRetry(): Promise<void> {
    const maxRetries = this.configService.get<number>('KAFKA_MAX_RETRIES', 5);
    const baseDelay = 1000;

    while (this.reconnectAttempts < maxRetries) {
      try {
        await this.producer.connect();
        this.isConnected = true;
        this.reconnectAttempts = 0;
        this.logger.log('✅ Kafka producer connected successfully');
        return;
      } catch (error) {
        this.reconnectAttempts++;
        const delay = Math.min(baseDelay * Math.pow(2, this.reconnectAttempts), 30000);
        
        this.logger.warn(
          `Failed to connect Kafka producer (attempt ${this.reconnectAttempts}/${maxRetries}): ${error.message}`
        );

        if (this.reconnectAttempts >= maxRetries) {
          this.logger.error('❌ Max retries reached. Producer will not be available.');
          this.isConnected = false;
          return;
        }

        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }

  private setupEventHandlers(): void {
    this.producer.on(this.producer.events.DISCONNECT, async () => {
      this.logger.warn('⚠️ Kafka producer disconnected. Attempting to reconnect...');
      this.isConnected = false;
      this.reconnectAttempts = 0;
      await this.connectWithRetry();
    });

    this.producer.on(this.producer.events.CONNECT, () => {
      this.logger.log('✅ Kafka producer reconnected');
      this.isConnected = true;
    });

    this.producer.on(this.producer.events.REQUEST_TIMEOUT, (payload) => {
      this.logger.error(`⏱️ Kafka request timeout: ${JSON.stringify(payload)}`);
    });
  }

  async onModuleDestroy() {
    try {
      await this.producer.disconnect();
      this.isConnected = false;
      this.logger.log('Kafka producer disconnected');
    } catch (error) {
      this.logger.error(`Error disconnecting Kafka producer: ${error.message}`);
    }
  }

  async sendEvent(topic: string, message: any, key?: string): Promise<RecordMetadata[]> {
    if (!this.isConnected) {
      throw new Error('Kafka producer is not connected. Event cannot be sent.');
    }

    try {
      const messageKey = key || (message.user_id && message.video_id ? `${message.user_id}:${message.video_id}` : message.user_id || null);
      
      const result = await this.producer.send({
        topic,
        messages: [
          {
            key: messageKey,
            value: JSON.stringify(message),
            timestamp: Date.now().toString(),
            headers: {
              'content-type': 'application/json',
              'event-type': message.event_type || 'unknown',
              'producer-id': this.configService.get<string>('KAFKA_CLIENT_ID'),
            },
          },
        ],
        // ✅ Add timeout
        timeout: this.configService.get<number>('KAFKA_REQUEST_TIMEOUT', 30000),
      });

      this.logger.debug(`Event sent to topic ${topic}: ${message.event_id || 'unknown'}`);
      return result;
    } catch (error) {
      this.logger.error(`Failed to send event to ${topic}: ${error.message}`);
      throw error;
    }
  }

  async sendBatch(topic: string, messages: any[]): Promise<RecordMetadata[]> {
    if (!this.isConnected) {
      throw new Error('Kafka producer is not connected');
    }

    if (messages.length === 0) {
      this.logger.warn('Attempted to send empty batch');
      return [];
    }

    try {
      const kafkaMessages = messages.map((msg) => ({
        key: msg.user_id && msg.video_id ? `${msg.user_id}:${msg.video_id}` : msg.user_id || null,
        value: JSON.stringify(msg),
        timestamp: Date.now().toString(),
        headers: {
          'content-type': 'application/json',
          'event-type': msg.event_type || 'unknown',
        },
      }));

      const result = await this.producer.send({
        topic,
        messages: kafkaMessages,
        timeout: this.configService.get<number>('KAFKA_REQUEST_TIMEOUT', 30000),
      });

      this.logger.log(`Batch of ${messages.length} events sent to topic ${topic}`);
      return result;
    } catch (error) {
      this.logger.error(`Failed to send batch to ${topic}: ${error.message}`);
      throw error;
    }
  }

  isProducerConnected(): boolean {
    return this.isConnected;
  }
}
```

---

### 2. Fix Consumer với Manual Commit & DLQ

**File**: `src/modules/events/events.consumer.ts`

```typescript
import { Injectable, OnModuleInit, OnApplicationShutdown, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Kafka, Consumer, EachMessagePayload, TopicPartitionOffsetAndMetadata } from 'kafkajs';
import { ClickHouseService } from '../../config/clickhouse.config';
import { EventsProducer } from './events.producer';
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
  private isShuttingDown = false;
  
  // ✅ For manual offset commit
  private pendingOffsets: TopicPartitionOffsetAndMetadata[] = [];
  
  // ✅ For poison pill detection
  private messageRetries = new Map<string, number>();
  private readonly MAX_RETRIES = 3;

  constructor(
    private configService: ConfigService,
    private clickhouseService: ClickHouseService,
    private eventsProducer: EventsProducer,
  ) {
    const brokers = this.configService.get<string>('KAFKA_BROKER', 'localhost:9092').split(',');
    const clientId = this.configService.get<string>('KAFKA_CLIENT_ID', 'video-recommendation-service');
    const groupId = this.configService.get<string>('KAFKA_GROUP_ID', 'recommendation-consumer-group');

    this.BUFFER_SIZE = this.configService.get<number>('EVENT_BUFFER_SIZE', 1000);
    this.FLUSH_INTERVAL_MS = this.configService.get<number>('EVENT_FLUSH_INTERVAL_MS', 5000);
    this.TOPIC_VIDEO_EVENTS = this.configService.get<string>('KAFKA_TOPIC_VIDEO_EVENTS', 'video-events');
    this.DLQ_TOPIC = `${this.TOPIC_VIDEO_EVENTS}-dlq`;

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

    this.consumer = this.kafka.consumer({
      groupId,
      sessionTimeout: 30000,
      heartbeatInterval: 3000,
      maxBytesPerPartition: 1048576, // 1MB
      // ✅ Disable auto-commit for manual control
      autoCommit: false,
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

  async onApplicationShutdown(signal?: string): Promise<void> {
    this.logger.warn(`⚠️ Received shutdown signal: ${signal}`);
    this.isShuttingDown = true;

    try {
      // 1. Pause consumer
      this.logger.log('1. Pausing consumer...');
      await this.consumer.pause([{ topic: this.TOPIC_VIDEO_EVENTS }]);

      // 2. Stop periodic flush
      if (this.flushInterval) {
        clearInterval(this.flushInterval);
      }

      // 3. Wait for in-flight processing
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
    // ✅ Skip if shutting down
    if (this.isShuttingDown) {
      this.logger.warn('Skipping message - shutdown in progress');
      return;
    }

    const { topic, partition, message } = payload;
    const messageKey = `${topic}-${partition}-${message.offset}`;

    try {
      const event: PlaybackEvent = JSON.parse(message.value?.toString() || '{}');

      // Validate required fields
      if (!event.event_id || !event.user_id || !event.video_id) {
        this.logger.warn(`Invalid event received, sending to DLQ`);
        await this.sendToDLQ(message, 'Invalid event schema');
        return;
      }

      this.logger.debug(
        `Received event: ${event.event_id} from ${topic}[${partition}] @ offset ${message.offset}`,
      );

      // Add to buffer
      this.eventBuffer.push(event);
      
      // ✅ Track offset for later commit
      this.pendingOffsets.push({
        topic,
        partition,
        offset: (parseInt(message.offset) + 1).toString(),
      });

      // ✅ Clear retry count on success
      this.messageRetries.delete(messageKey);

      // Flush if buffer is full
      if (this.eventBuffer.length >= this.BUFFER_SIZE) {
        await this.flushBuffer();
      }
    } catch (error) {
      const retryCount = this.messageRetries.get(messageKey) || 0;

      if (retryCount >= this.MAX_RETRIES) {
        this.logger.error(
          `❌ Poison pill detected (retries: ${retryCount}): offset ${message.offset}`
        );
        
        // ✅ Send to poison pill topic
        await this.sendToDLQ(message, `Poison pill after ${retryCount} retries: ${error.message}`);
        
        // Clean up and move on
        this.messageRetries.delete(messageKey);
        return;
      }

      // Increment retry count
      this.messageRetries.set(messageKey, retryCount + 1);
      this.logger.warn(
        `Retry ${retryCount + 1}/${this.MAX_RETRIES} for message at offset ${message.offset}: ${error.message}`
      );

      throw error; // Let Kafka retry
    }
  }

  private async flushBuffer(): Promise<void> {
    if (this.eventBuffer.length === 0) {
      return;
    }

    const eventsToFlush = [...this.eventBuffer];
    const offsetsToCommit = [...this.pendingOffsets];
    
    this.eventBuffer = [];
    this.pendingOffsets = [];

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
      await this.clickhouseService.insert('playback_events', clickhouseEvents);

      // ✅ Commit offsets ONLY after successful insert
      if (offsetsToCommit.length > 0) {
        await this.consumer.commitOffsets(offsetsToCommit);
      }

      this.logger.log(
        `✅ Successfully flushed ${eventsToFlush.length} events and committed ${offsetsToCommit.length} offsets`
      );
    } catch (error) {
      this.logger.error(`❌ Failed to flush buffer: ${error.message}`);

      // ✅ Save to Dead Letter Queue (file-based)
      await this.saveToDLQFile(eventsToFlush);

      // ✅ Re-add to buffer for next retry (with limit)
      this.eventBuffer.unshift(...eventsToFlush);
      this.pendingOffsets.unshift(...offsetsToCommit);

      // Prevent memory overflow
      if (this.eventBuffer.length > this.BUFFER_SIZE * 3) {
        const overflow = this.eventBuffer.length - this.BUFFER_SIZE;
        this.logger.error(`⚠️ Buffer overflow: dropping ${overflow} oldest events`);
        this.eventBuffer = this.eventBuffer.slice(-this.BUFFER_SIZE);
        this.pendingOffsets = this.pendingOffsets.slice(-this.BUFFER_SIZE);
      }
    }
  }

  private async sendToDLQ(message: any, reason: string): Promise<void> {
    try {
      await this.eventsProducer.sendEvent(
        this.DLQ_TOPIC,
        {
          original_message: message.value?.toString(),
          error_reason: reason,
          timestamp: new Date().toISOString(),
          partition: message.partition,
          offset: message.offset,
        }
      );
      this.logger.warn(`⚠️ Message sent to DLQ: ${reason}`);
    } catch (error) {
      this.logger.error(`Failed to send to DLQ: ${error.message}`);
    }
  }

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
```

---

### 3. Update .env Configuration

**File**: `.env`

```bash
# Add these new configs
KAFKA_ALLOW_AUTO_TOPIC_CREATION=false
KAFKA_TRANSACTION_TIMEOUT=30000
KAFKA_REQUEST_TIMEOUT=30000
KAFKA_COMPRESSION_TYPE=gzip
KAFKA_MAX_RETRIES=5

# ClickHouse timeout
CLICKHOUSE_TIMEOUT=10000

# Monitoring
PROMETHEUS_ENABLED=true
PROMETHEUS_PORT=9090
```

---

## ✅ Testing Commands

```bash
# 1. Test graceful shutdown
npm run start:dev
# Press Ctrl+C and check logs

# 2. Test Kafka disconnection
# Stop Kafka, then restart it, check if producer reconnects

# 3. Check DLQ folder
ls -la dlq/

# 4. Monitor metrics
curl http://localhost:3000/metrics

# 5. Health check
curl http://localhost:3000/health
```

---

## 📊 Monitoring Setup (Next Steps)

```typescript
// health/health.module.ts
import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { HealthController } from './health.controller';
import { KafkaHealthIndicator } from './kafka.health';
import { ClickHouseHealthIndicator } from './clickhouse.health';

@Module({
  imports: [TerminusModule],
  controllers: [HealthController],
  providers: [KafkaHealthIndicator, ClickHouseHealthIndicator],
})
export class HealthModule {}
```

Bạn muốn tôi implement thêm phần nào? Circuit Breaker, Health Checks, hoặc Metrics? 🚀
