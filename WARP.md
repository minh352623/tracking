# WARP.md

This file provides guidance to WARP (warp.dev) when working with code in this repository.

## Project Overview

A video event tracking system using **NestJS + Kafka + ClickHouse** for real-time video analytics. The system collects playback events, processes them through Kafka, stores in ClickHouse, and aggregates watch sessions via cronjob.

## Commands

### Development
```bash
npm install                # Install dependencies
npm run start:dev          # Start with hot-reload (port 3000)
npm run build              # Build TypeScript to dist/
npm run start:prod         # Run production build
```

### Testing
```bash
npm test                   # Run unit tests (Jest)
npm run test:watch         # Watch mode
npm run test:cov           # With coverage
npm run test:e2e           # E2E tests (requires jest-e2e.json)
```

### Linting
```bash
npm run lint               # ESLint with auto-fix
npm run format             # Prettier formatting
```

### Infrastructure (Makefile)
```bash
make setup                 # Complete setup: Kafka + DB + npm install
make start-kafka           # Start Kafka via docker-compose
make stop-kafka            # Stop Kafka containers
make init-db               # Initialize ClickHouse schema
make test-api              # Send a test event to API
make check-events          # Query recent events from ClickHouse
make check-sessions        # Query recent sessions from ClickHouse
```

### Database Initialization
```bash
# Run ClickHouse init script
clickhouse-client \
  --host localhost \
  --port 9000 \
  --database observability \
  --user default \
  --password test \
  < database/clickhouse/init.sql
```

## Architecture

```
Client → NestJS API (port 3000) → Kafka Producer → Kafka Topic (video-events)
                                                            ↓
                                                   Kafka Consumer
                                                            ↓
                                          ClickHouse (playback_events table)
                                                            ↓
                                            Cronjob (every 2 minutes)
                                                            ↓
                                          ClickHouse (watch_sessions table)
```

### Key Components

**Events Module** (`src/modules/events/`)
- `events.controller.ts` - REST API endpoints (`/api/v1/events/track`, `/track-batch`, `/stats`)
- `events.service.ts` - Orchestrates event publishing
- `events.producer.ts` - Kafka producer with transaction support
- `events.consumer.ts` - Kafka consumer with buffer/batch insert to ClickHouse

**Sessions Module** (`src/modules/sessions/`)
- `sessions.service.ts` - Cronjob that aggregates raw events into watch sessions every 2 minutes

**ClickHouse Config** (`src/config/clickhouse.config.ts`)
- Singleton service for ClickHouse operations (query, insert, execute)

### Data Flow Patterns

1. **Event Buffering**: Consumer buffers events in memory (configurable via `EVENT_BUFFER_SIZE`), flushes to ClickHouse on buffer full or interval (`EVENT_FLUSH_INTERVAL_MS`)

2. **Kafka Partitioning**: Events are partitioned by `user_id:video_id` key to ensure ordering for same user-video combination

3. **Session Deduplication**: Aggregation cronjob queries existing session IDs before insert to prevent duplicates

### Database Tables

- `playback_events` - Raw events, partitioned by month on `impression_timestamp`, ordered by `(user_id, impression_timestamp, event_type)`
- `watch_sessions` - Aggregated sessions, partitioned by month on `started_at`, ordered by `(user_id, started_at)`

## Event Types

`view_start`, `view_end`, `scroll_pass`, `like`, `comment`, `share`, `follow_creator`, `save`, `report`, `pause`, `resume`, `seek`

## Environment Variables

Key variables (see `.env.example` for full list):
- `CLICKHOUSE_HOST`, `CLICKHOUSE_PORT`, `CLICKHOUSE_DB` - ClickHouse connection
- `KAFKA_BROKER`, `KAFKA_TOPIC_VIDEO_EVENTS` - Kafka configuration
- `EVENT_BUFFER_SIZE` (default 1000), `EVENT_FLUSH_INTERVAL_MS` (default 5000) - Batch processing

## URLs

- API: `http://localhost:3000`
- Swagger: `http://localhost:3000/api`
- Kafka UI: `http://localhost:8080`
