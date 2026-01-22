# Implementation Plan: Video Recommendation System với NestJS

## Tổng quan dự án

Xây dựng hệ thống recommendation video tracking events sử dụng:
- **Backend Framework**: NestJS (TypeScript)
- **Message Broker**: Kafka (Docker)
- **Analytics Database**: ClickHouse (existing config)
- **Metadata Database**: PostgreSQL
- **Cache**: Redis
- **Video Platform**: PeerTube Integration

## Cấu hình môi trường

```env
# ClickHouse (Existing)
CLICKHOUSE_HOST=localhost
CLICKHOUSE_PORT=8123
CLICKHOUSE_DB=observability
CLICKHOUSE_USER=default
CLICKHOUSE_PASSWORD=test

# Kafka (Docker)
KAFKA_BROKER=localhost:9092
KAFKA_CLIENT_ID=video-recommendation
KAFKA_GROUP_ID=recommendation-consumer

# PostgreSQL
POSTGRES_HOST=localhost
POSTGRES_PORT=5432
POSTGRES_DB=recommendation
POSTGRES_USER=postgres
POSTGRES_PASSWORD=postgres

# Redis
REDIS_HOST=localhost
REDIS_PORT=6379

# Application
NODE_ENV=development
PORT=3000
```

## Phase 1: Setup Infrastructure (Days 1-2)

### 1.1 Docker Setup cho Kafka

**File**: `docker-compose.yml`

```yaml
version: '3.8'

services:
  zookeeper:
    image: confluentinc/cp-zookeeper:7.5.0
    environment:
      ZOOKEEPER_CLIENT_PORT: 2181
      ZOOKEEPER_TICK_TIME: 2000
    ports:
      - "2181:2181"

  kafka:
    image: confluentinc/cp-kafka:7.5.0
    depends_on:
      - zookeeper
    ports:
      - "9092:9092"
      - "29092:29092"
    environment:
      KAFKA_BROKER_ID: 1
      KAFKA_ZOOKEEPER_CONNECT: zookeeper:2181
      KAFKA_ADVERTISED_LISTENERS: PLAINTEXT://localhost:9092,PLAINTEXT_HOST://localhost:29092
      KAFKA_LISTENER_SECURITY_PROTOCOL_MAP: PLAINTEXT:PLAINTEXT,PLAINTEXT_HOST:PLAINTEXT
      KAFKA_INTER_BROKER_LISTENER_NAME: PLAINTEXT
      KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR: 1
      KAFKA_AUTO_CREATE_TOPICS_ENABLE: 'true'

  kafka-ui:
    image: provectuslabs/kafka-ui:latest
    depends_on:
      - kafka
    ports:
      - "8080:8080"
    environment:
      KAFKA_CLUSTERS_0_NAME: local
      KAFKA_CLUSTERS_0_BOOTSTRAPSERVERS: kafka:9092

  postgres:
    image: postgres:15-alpine
    ports:
      - "5432:5432"
    environment:
      POSTGRES_DB: recommendation
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
    volumes:
      - postgres_data:/var/lib/postgresql/data

  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"
    volumes:
      - redis_data:/data

volumes:
  postgres_data:
  redis_data:
```

### 1.2 Khởi tạo NestJS Project

```bash
# Create new NestJS project
npm i -g @nestjs/cli
nest new video-recommendation-service

# Install dependencies
npm install @nestjs/microservices kafkajs
npm install @nestjs/typeorm typeorm pg
npm install @clickhouse/client
npm install ioredis
npm install class-validator class-transformer
npm install @nestjs/config
npm install @nestjs/swagger

# Dev dependencies
npm install -D @types/node
```

### 1.3 Project Structure

```
src/
├── main.ts
├── app.module.ts
├── config/
│   ├── kafka.config.ts
│   ├── clickhouse.config.ts
│   ├── database.config.ts
│   └── redis.config.ts
├── common/
│   ├── constants/
│   ├── decorators/
│   ├── filters/
│   ├── guards/
│   ├── interceptors/
│   └── pipes/
├── modules/
│   ├── events/
│   │   ├── dto/
│   │   ├── events.controller.ts
│   │   ├── events.service.ts
│   │   ├── events.producer.ts
│   │   ├── events.consumer.ts
│   │   └── events.module.ts
│   ├── sessions/
│   │   ├── entities/
│   │   ├── sessions.service.ts
│   │   ├── sessions.repository.ts
│   │   └── sessions.module.ts
│   ├── recommendations/
│   │   ├── dto/
│   │   ├── recommendations.controller.ts
│   │   ├── recommendations.service.ts
│   │   ├── inference.service.ts
│   │   └── recommendations.module.ts
│   ├── users/
│   │   ├── entities/
│   │   ├── users.controller.ts
│   │   ├── users.service.ts
│   │   └── users.module.ts
│   └── videos/
│       ├── entities/
│       ├── videos.controller.ts
│       ├── videos.service.ts
│       └── videos.module.ts
└── database/
    ├── migrations/
    └── seeds/
```

## Phase 2: Core Infrastructure Setup (Days 3-5)

### 2.1 ClickHouse Integration

**File**: `src/config/clickhouse.config.ts`

```typescript
import { createClient } from '@clickhouse/client';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class ClickHouseService {
  private client;

  constructor(private configService: ConfigService) {
    this.client = createClient({
      host: `http://${this.configService.get('CLICKHOUSE_HOST')}:${this.configService.get('CLICKHOUSE_PORT')}`,
      database: this.configService.get('CLICKHOUSE_DB'),
      username: this.configService.get('CLICKHOUSE_USER'),
      password: this.configService.get('CLICKHOUSE_PASSWORD'),
    });
  }

  async query(sql: string): Promise<any> {
    return await this.client.query({ query: sql });
  }

  async insert(table: string, values: any[]): Promise<void> {
    await this.client.insert({
      table,
      values,
      format: 'JSONEachRow',
    });
  }

  getClient() {
    return this.client;
  }
}
```

### 2.2 Kafka Configuration

**File**: `src/config/kafka.config.ts`

```typescript
import { KafkaOptions, Transport } from '@nestjs/microservices';
import { ConfigService } from '@nestjs/config';

export const getKafkaConfig = (configService: ConfigService): KafkaOptions => ({
  transport: Transport.KAFKA,
  options: {
    client: {
      clientId: configService.get('KAFKA_CLIENT_ID') || 'video-recommendation',
      brokers: [configService.get('KAFKA_BROKER') || 'localhost:9092'],
    },
    consumer: {
      groupId: configService.get('KAFKA_GROUP_ID') || 'recommendation-consumer',
    },
  },
});
```

### 2.3 Database Schemas (ClickHouse)

**File**: `database/clickhouse/init.sql`

```sql
-- Playback Events Table
CREATE TABLE IF NOT EXISTS playback_events (
    event_id UUID,
    user_id String,
    video_id String,
    session_id String,
    event_type Enum8(
        'view_start' = 1,
        'view_end' = 2,
        'scroll_pass' = 3,
        'like' = 4,
        'comment' = 5,
        'share' = 6,
        'follow_creator' = 7,
        'save' = 8,
        'report' = 9
    ),
    position_index Int32,
    impression_timestamp DateTime64(3),
    scroll_speed_ms Float32,
    device_type Enum8('ios' = 1, 'android' = 2, 'web' = 3),
    network_type Enum8('wifi' = 1, '4g' = 2, '5g' = 3, 'other' = 4),
    geo_location String,
    time_of_day Int8,
    day_of_week Int8,
    created_at DateTime DEFAULT now()
) ENGINE = MergeTree()
PARTITION BY toYYYYMM(impression_timestamp)
ORDER BY (user_id, impression_timestamp, event_type)
SETTINGS index_granularity = 8192;

-- Watch Sessions Table
CREATE TABLE IF NOT EXISTS watch_sessions (
    session_id String,
    user_id String,
    video_id String,
    started_at DateTime,
    ended_at DateTime,
    total_watch_time_ms Int32,
    is_finished Boolean,
    video_duration_ms Int32,
    effective_watch_time_ms Int32,
    num_pauses Int16,
    num_resumes Int16,
    num_replays Int16,
    scrolled_in Boolean,
    scrolled_out Boolean,
    exit_reason Enum8('scroll' = 1, 'end_video' = 2, 'close_app' = 3, 'click_other' = 4),
    watch_time_ratio Float32,
    is_valid_view Boolean,
    created_at DateTime DEFAULT now()
) ENGINE = MergeTree()
PARTITION BY toYYYYMM(started_at)
ORDER BY (user_id, started_at)
SETTINGS index_granularity = 8192;
```

### 2.4 PostgreSQL Entities

**File**: `src/modules/users/entities/user.entity.ts`

```typescript
import { Entity, Column, PrimaryColumn, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('users')
export class User {
  @PrimaryColumn({ type: 'varchar', length: 255 })
  user_id: string;

  @CreateDateColumn()
  created_at: Date;

  @Column({ type: 'int', nullable: true })
  age: number;

  @Column({ type: 'varchar', length: 20, default: 'unknown' })
  gender: string;

  @Column({ type: 'varchar', length: 10, nullable: true })
  language: string;

  @Column({ type: 'text', array: true, nullable: true })
  interested_categories: string[];

  @Column({ type: 'int', default: 0 })
  avg_daily_watch_time_ms: number;

  @Column({ type: 'varchar', length: 50, nullable: true })
  device_type: string;

  @Column({ type: 'text', array: true, nullable: true })
  preferred_creators: string[];

  @Column({ type: 'float', default: 0 })
  engagement_score: number;

  @Column({ type: 'varchar', length: 100, nullable: true })
  region: string;

  @UpdateDateColumn()
  updated_at: Date;
}
```

**File**: `src/modules/videos/entities/video.entity.ts`

```typescript
import { Entity, Column, PrimaryColumn, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('videos')
export class Video {
  @PrimaryColumn({ type: 'varchar', length: 255 })
  video_id: string;

  @Column({ type: 'varchar', length: 255 })
  creator_id: string;

  @CreateDateColumn()
  upload_time: Date;

  @Column({ type: 'int' })
  duration_ms: number;

  @Column({ type: 'varchar', length: 100, nullable: true })
  category: string;

  @Column({ type: 'text', array: true, nullable: true })
  tags: string[];

  @Column({ type: 'varchar', length: 10, nullable: true })
  language: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  sound_id: string;

  @Column({ type: 'text', nullable: true })
  thumbnail_url: string;

  @Column({ type: 'boolean', default: false })
  is_trending: boolean;

  @Column({ type: 'varchar', length: 255, nullable: true })
  peertube_uuid: string;

  @UpdateDateColumn()
  updated_at: Date;
}
```

## Phase 3: Event Tracking Implementation (Days 6-8)

### 3.1 Event DTOs

**File**: `src/modules/events/dto/track-event.dto.ts`

```typescript
import { IsString, IsEnum, IsNumber, IsUUID, IsOptional, IsDateString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export enum EventType {
  VIEW_START = 'view_start',
  VIEW_END = 'view_end',
  SCROLL_PASS = 'scroll_pass',
  LIKE = 'like',
  COMMENT = 'comment',
  SHARE = 'share',
  FOLLOW_CREATOR = 'follow_creator',
  SAVE = 'save',
  REPORT = 'report',
}

export enum DeviceType {
  IOS = 'ios',
  ANDROID = 'android',
  WEB = 'web',
}

export enum NetworkType {
  WIFI = 'wifi',
  FOUR_G = '4g',
  FIVE_G = '5g',
  OTHER = 'other',
}

export class TrackEventDto {
  @ApiProperty()
  @IsUUID()
  event_id: string;

  @ApiProperty()
  @IsString()
  user_id: string;

  @ApiProperty()
  @IsString()
  video_id: string;

  @ApiProperty()
  @IsString()
  session_id: string;

  @ApiProperty({ enum: EventType })
  @IsEnum(EventType)
  event_type: EventType;

  @ApiProperty()
  @IsNumber()
  position_index: number;

  @ApiProperty()
  @IsDateString()
  impression_timestamp: string;

  @ApiProperty()
  @IsNumber()
  @IsOptional()
  scroll_speed_ms?: number;

  @ApiProperty({ enum: DeviceType })
  @IsEnum(DeviceType)
  device_type: DeviceType;

  @ApiProperty({ enum: NetworkType })
  @IsEnum(NetworkType)
  network_type: NetworkType;

  @ApiProperty()
  @IsString()
  @IsOptional()
  geo_location?: string;

  @ApiProperty()
  @IsNumber()
  time_of_day: number;

  @ApiProperty()
  @IsNumber()
  day_of_week: number;
}
```

### 3.2 Events Controller

**File**: `src/modules/events/events.controller.ts`

```typescript
import { Controller, Post, Body, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { EventsService } from './events.service';
import { TrackEventDto } from './dto/track-event.dto';

@ApiTags('Events')
@Controller('api/v1/events')
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Post('track')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Track user event' })
  @ApiResponse({ status: 202, description: 'Event accepted for processing' })
  async trackEvent(@Body() trackEventDto: TrackEventDto) {
    await this.eventsService.publishEvent(trackEventDto);
    return {
      status: 'success',
      event_id: trackEventDto.event_id,
      message: 'Event queued for processing',
    };
  }

  @Post('track-batch')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Track multiple events in batch' })
  async trackBatchEvents(@Body() events: TrackEventDto[]) {
    await this.eventsService.publishBatchEvents(events);
    return {
      status: 'success',
      count: events.length,
      message: 'Events queued for processing',
    };
  }
}
```

### 3.3 Kafka Producer Service

**File**: `src/modules/events/events.producer.ts`

```typescript
import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Kafka, Producer, ProducerRecord } from 'kafkajs';
import { Logger } from '@nestjs/common';

@Injectable()
export class EventsProducer implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EventsProducer.name);
  private kafka: Kafka;
  private producer: Producer;

  constructor(private configService: ConfigService) {
    this.kafka = new Kafka({
      clientId: this.configService.get('KAFKA_CLIENT_ID'),
      brokers: [this.configService.get('KAFKA_BROKER')],
    });
    this.producer = this.kafka.producer();
  }

  async onModuleInit() {
    await this.producer.connect();
    this.logger.log('Kafka producer connected');
  }

  async onModuleDestroy() {
    await this.producer.disconnect();
  }

  async sendEvent(topic: string, message: any): Promise<void> {
    try {
      await this.producer.send({
        topic,
        messages: [
          {
            key: message.user_id,
            value: JSON.stringify(message),
            timestamp: Date.now().toString(),
          },
        ],
      });
      this.logger.debug(`Event sent to topic ${topic}`);
    } catch (error) {
      this.logger.error(`Failed to send event: ${error.message}`);
      throw error;
    }
  }

  async sendBatch(topic: string, messages: any[]): Promise<void> {
    try {
      await this.producer.send({
        topic,
        messages: messages.map((msg) => ({
          key: msg.user_id,
          value: JSON.stringify(msg),
          timestamp: Date.now().toString(),
        })),
      });
      this.logger.debug(`Batch of ${messages.length} events sent to topic ${topic}`);
    } catch (error) {
      this.logger.error(`Failed to send batch: ${error.message}`);
      throw error;
    }
  }
}
```

### 3.4 Events Service

**File**: `src/modules/events/events.service.ts`

```typescript
import { Injectable, Logger } from '@nestjs/common';
import { EventsProducer } from './events.producer';
import { TrackEventDto } from './dto/track-event.dto';

@Injectable()
export class EventsService {
  private readonly logger = new Logger(EventsService.name);
  private readonly TOPIC_VIDEO_EVENTS = 'video-events';

  constructor(private readonly eventsProducer: EventsProducer) {}

  async publishEvent(event: TrackEventDto): Promise<void> {
    try {
      await this.eventsProducer.sendEvent(this.TOPIC_VIDEO_EVENTS, event);
      this.logger.log(`Event ${event.event_id} published successfully`);
    } catch (error) {
      this.logger.error(`Failed to publish event: ${error.message}`);
      throw error;
    }
  }

  async publishBatchEvents(events: TrackEventDto[]): Promise<void> {
    try {
      await this.eventsProducer.sendBatch(this.TOPIC_VIDEO_EVENTS, events);
      this.logger.log(`Batch of ${events.length} events published successfully`);
    } catch (error) {
      this.logger.error(`Failed to publish batch: ${error.message}`);
      throw error;
    }
  }
}
```

(Continued in next sections...)

## Phase 4: Event Consumer & Storage (Days 9-11)

### 4.1 Kafka Consumer

**File**: `src/modules/events/events.consumer.ts`

```typescript
import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Kafka, Consumer, EachMessagePayload } from 'kafkajs';
import { ClickHouseService } from '../../config/clickhouse.config';

@Injectable()
export class EventsConsumer implements OnModuleInit {
  private readonly logger = new Logger(EventsConsumer.name);
  private kafka: Kafka;
  private consumer: Consumer;
  private eventBuffer: any[] = [];
  private readonly BUFFER_SIZE = 1000;
  private readonly FLUSH_INTERVAL_MS = 5000;

  constructor(
    private configService: ConfigService,
    private clickhouseService: ClickHouseService,
  ) {
    this.kafka = new Kafka({
      clientId: this.configService.get('KAFKA_CLIENT_ID'),
      brokers: [this.configService.get('KAFKA_BROKER')],
    });
    this.consumer = this.kafka.consumer({
      groupId: this.configService.get('KAFKA_GROUP_ID'),
    });
  }

  async onModuleInit() {
    await this.consumer.connect();
    await this.consumer.subscribe({ topic: 'video-events', fromBeginning: false });

    await this.consumer.run({
      eachMessage: async (payload: EachMessagePayload) => {
        await this.handleMessage(payload);
      },
    });

    // Periodic flush
    setInterval(() => this.flushBuffer(), this.FLUSH_INTERVAL_MS);

    this.logger.log('Kafka consumer started');
  }

  private async handleMessage(payload: EachMessagePayload) {
    const { topic, partition, message } = payload;
    const event = JSON.parse(message.value.toString());

    this.logger.debug(`Received event: ${event.event_id}`);
    this.eventBuffer.push(event);

    if (this.eventBuffer.length >= this.BUFFER_SIZE) {
      await this.flushBuffer();
    }
  }

  private async flushBuffer() {
    if (this.eventBuffer.length === 0) return;

    try {
      await this.clickhouseService.insert('playback_events', this.eventBuffer);
      this.logger.log(`Flushed ${this.eventBuffer.length} events to ClickHouse`);
      this.eventBuffer = [];
    } catch (error) {
      this.logger.error(`Failed to flush buffer: ${error.message}`);
    }
  }
}
```

## Phase 5: Recommendations Implementation (Days 12-15)

### 5.1 Recommendations Controller

**File**: `src/modules/recommendations/recommendations.controller.ts`

```typescript
import { Controller, Get, Query, Param } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { RecommendationsService } from './recommendations.service';

@ApiTags('Recommendations')
@Controller('api/v1/recommendations')
export class RecommendationsController {
  constructor(private readonly recommendationsService: RecommendationsService) {}

  @Get('feed')
  @ApiOperation({ summary: 'Get personalized video feed' })
  async getFeed(
    @Query('user_id') userId: string,
    @Query('limit') limit: number = 20,
    @Query('offset') offset: number = 0,
  ) {
    return await this.recommendationsService.getPersonalizedFeed(userId, limit, offset);
  }

  @Get('similar/:video_id')
  @ApiOperation({ summary: 'Get similar videos' })
  async getSimilarVideos(
    @Param('video_id') videoId: string,
    @Query('limit') limit: number = 10,
  ) {
    return await this.recommendationsService.getSimilarVideos(videoId, limit);
  }
}
```

## Phase 6: Session Aggregation (Days 16-17)

### 6.1 Session Aggregation Service

**File**: `src/modules/sessions/sessions.service.ts`

```typescript
import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ClickHouseService } from '../../config/clickhouse.config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Video } from '../videos/entities/video.entity';

@Injectable()
export class SessionsService {
  private readonly logger = new Logger(SessionsService.name);

  constructor(
    private clickhouseService: ClickHouseService,
    @InjectRepository(Video)
    private videoRepository: Repository<Video>,
  ) {}

  @Cron(CronExpression.EVERY_5_MINUTES)
  async aggregateSessions() {
    this.logger.log('Starting session aggregation...');

    const query = `
      SELECT
        session_id,
        user_id,
        video_id,
        min(impression_timestamp) as started_at,
        max(impression_timestamp) as ended_at,
        groupArray(event_type) as events,
        countIf(event_type = 'scroll_pass') as scroll_count,
        argMax(event_type, impression_timestamp) as last_event
      FROM playback_events
      WHERE impression_timestamp >= now() - INTERVAL 5 MINUTE
      GROUP BY session_id, user_id, video_id
      HAVING countIf(event_type IN ('view_start', 'view_end')) > 0
    `;

    const result = await this.clickhouseService.query(query);
    // Process and insert into watch_sessions
    // ... implementation details

    this.logger.log('Session aggregation completed');
  }
}
```

## Estimated Timeline

- **Phase 1** (Days 1-2): Infrastructure Setup
- **Phase 2** (Days 3-5): Core Services Configuration
- **Phase 3** (Days 6-8): Event Tracking
- **Phase 4** (Days 9-11): Event Processing
- **Phase 5** (Days 12-15): Recommendations
- **Phase 6** (Days 16-17): Session Aggregation
- **Phase 7** (Days 18-20): Testing & Optimization

**Total**: ~20 working days

## Next Steps

1. Review and approve this plan
2. Setup development environment
3. Begin Phase 1 implementation
4. Schedule daily standups for progress tracking
