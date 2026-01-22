# Quick Start Guide: Video Recommendation System

## Prerequisites

- Node.js >= 18.x
- Docker & Docker Compose
- ClickHouse (already installed with existing config)

## Step 1: Setup Infrastructure

### 1.1 Start Kafka, PostgreSQL, and Redis

```bash
# Start all services
docker-compose -f docker-compose.kafka.yml up -d

# Verify services are running
docker-compose -f docker-compose.kafka.yml ps

# Check logs
docker-compose -f docker-compose.kafka.yml logs -f
```

Expected output:
- Kafka on `localhost:9092`
- Kafka UI on `http://localhost:8080`
- PostgreSQL on `localhost:5432`
- Redis on `localhost:6379`

### 1.2 Initialize ClickHouse Schema

```bash
# Connect to your existing ClickHouse
clickhouse-client --host localhost --port 9000 --database observability --user default --password test

# Run the init script
clickhouse-client --host localhost --port 9000 --database observability --user default --password test < database/clickhouse/init.sql

# Verify tables created
clickhouse-client --host localhost --port 9000 --database observability --user default --password test --query "SHOW TABLES"
```

Expected tables:
- `playback_events`
- `watch_sessions`
- `watch_sessions_mv` (materialized view)

### 1.3 Initialize PostgreSQL Schema

PostgreSQL schema is automatically initialized via Docker volume mount to `database/postgres/init.sql`

Verify:
```bash
docker exec -it postgres-recommendation psql -U postgres -d recommendation -c "\dt"
```

Expected tables:
- `users`
- `videos`

## Step 2: Create NestJS Application

### 2.1 Initialize Project

```bash
# Install NestJS CLI globally
npm i -g @nestjs/cli

# Create new project
nest new video-recommendation-service

# Navigate to project
cd video-recommendation-service
```

### 2.2 Install Dependencies

```bash
# Core dependencies
npm install @nestjs/microservices kafkajs
npm install @nestjs/typeorm typeorm pg
npm install @clickhouse/client
npm install ioredis
npm install class-validator class-transformer
npm install @nestjs/config
npm install @nestjs/swagger
npm install @nestjs/schedule

# Dev dependencies
npm install -D @types/node
npm install -D @types/ioredis
```

### 2.3 Setup Environment Variables

```bash
# Copy example env file
cp .env.example .env

# Edit .env with your configurations (already pre-configured for local)
```

## Step 3: Project Structure Setup

```bash
# Create directory structure
mkdir -p src/config
mkdir -p src/modules/events/{dto,interfaces}
mkdir -p src/modules/sessions
mkdir -p src/modules/recommendations/{dto,interfaces}
mkdir -p src/modules/users/entities
mkdir -p src/modules/videos/entities
mkdir -p src/common/{constants,decorators,filters,guards,interceptors,pipes}
mkdir -p src/database/{migrations,seeds}
```

## Step 4: Verify Setup

### 4.1 Check Kafka Topics

Access Kafka UI: http://localhost:8080

Create topic manually (or will be auto-created):
- Topic: `video-events`
- Partitions: 10
- Replication Factor: 1

### 4.2 Test ClickHouse Connection

```bash
clickhouse-client --host localhost --port 9000 --database observability --user default --password test --query "SELECT 1"
```

### 4.3 Test PostgreSQL Connection

```bash
docker exec -it postgres-recommendation psql -U postgres -d recommendation -c "SELECT version();"
```

### 4.4 Test Redis Connection

```bash
docker exec -it redis-cache redis-cli PING
```

Expected: `PONG`

## Step 5: Development Workflow

### 5.1 Start Development Server

```bash
npm run start:dev
```

### 5.2 Access API Documentation

Once the NestJS app is running with Swagger:
```
http://localhost:3000/api
```

### 5.3 Test Event Tracking

```bash
# Send a test event
curl -X POST http://localhost:3000/api/v1/events/track \
  -H "Content-Type: application/json" \
  -d '{
    "event_id": "550e8400-e29b-41d4-a716-446655440000",
    "user_id": "user_123",
    "video_id": "video_456",
    "session_id": "session_789",
    "event_type": "view_start",
    "position_index": 5,
    "impression_timestamp": "2026-01-21T15:00:00.000Z",
    "scroll_speed_ms": 850.5,
    "device_type": "ios",
    "network_type": "wifi",
    "geo_location": "Ho Chi Minh City, Vietnam",
    "time_of_day": 15,
    "day_of_week": 2
  }'
```

### 5.4 Verify Event in ClickHouse

```bash
clickhouse-client --host localhost --database observability --user default --password test --query "SELECT * FROM playback_events ORDER BY created_at DESC LIMIT 10"
```

## Step 6: Monitoring

### 6.1 Monitor Kafka Topics

Kafka UI: http://localhost:8080
- View topics
- Monitor consumer lag
- Check messages

### 6.2 Monitor Application Logs

```bash
# NestJS logs
npm run start:dev

# Kafka logs
docker-compose -f docker-compose.kafka.yml logs -f kafka

# PostgreSQL logs
docker-compose -f docker-compose.kafka.yml logs -f postgres
```

### 6.3 Monitor ClickHouse Queries

```bash
# Watch query log
clickhouse-client --host localhost --query "SELECT * FROM system.query_log ORDER BY event_time DESC LIMIT 10"
```

## Troubleshooting

### Kafka Connection Issues

```bash
# Check Kafka is running
docker-compose -f docker-compose.kafka.yml ps kafka

# Restart Kafka
docker-compose -f docker-compose.kafka.yml restart kafka

# Check Kafka logs
docker-compose -f docker-compose.kafka.yml logs kafka
```

### ClickHouse Connection Issues

```bash
# Test connection
clickhouse-client --host localhost --port 9000 --database observability --user default --password test --query "SELECT 1"

# Check ClickHouse service
ps aux | grep clickhouse
```

### PostgreSQL Connection Issues

```bash
# Check PostgreSQL is running
docker-compose -f docker-compose.kafka.yml ps postgres

# Test connection
docker exec -it postgres-recommendation psql -U postgres -d recommendation -c "SELECT 1"
```

### Redis Connection Issues

```bash
# Check Redis is running
docker-compose -f docker-compose.kafka.yml ps redis

# Test connection
docker exec -it redis-cache redis-cli PING
```

## Useful Commands

```bash
# Stop all services
docker-compose -f docker-compose.kafka.yml down

# Stop and remove volumes
docker-compose -f docker-compose.kafka.yml down -v

# View all containers
docker ps -a

# Clean up Docker
docker system prune -a

# Rebuild specific service
docker-compose -f docker-compose.kafka.yml up -d --build kafka
```

## Next Steps

1. ✅ Infrastructure setup complete
2. 📝 Implement core modules (refer to IMPLEMENTATION_PLAN.md)
3. 🧪 Write unit tests
4. 🚀 Deploy to staging
5. 📊 Monitor and optimize

## Resources

- [NestJS Documentation](https://docs.nestjs.com/)
- [Kafka Documentation](https://kafka.apache.org/documentation/)
- [ClickHouse Documentation](https://clickhouse.com/docs)
- [TypeORM Documentation](https://typeorm.io/)
- [Implementation Plan](./IMPLEMENTATION_PLAN.md)
