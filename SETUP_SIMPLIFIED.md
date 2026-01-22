# 🎉 Setup Complete - Simplified Event Tracking System

## ✅ Đã cập nhật

### Loại bỏ (không cần thiết):
- ❌ PostgreSQL - Không quản lý users/videos
- ❌ Redis - Không cần caching
- ❌ AI/ML models - Không implement recommendations
- ❌ User/Video management - Chỉ track events

### Giữ lại (cần thiết):
- ✅ **Kafka** - Message broker cho events
- ✅ **ClickHouse** - Storage cho events & sessions (sử dụng config có sẵn)
- ✅ **NestJS** - API và business logic
- ✅ **Session Aggregation** - Cronjob mỗi 5 phút

## 📦 Files đã cập nhật

1. **`docker-compose.kafka.yml`** - Chỉ Kafka + Kafka UI
2. **`.env.example`** - Loại bỏ PostgreSQL/Redis config
3. **`database/clickhouse/init.sql`** - Simplified schema
4. **`package.json`** - Loại bỏ typeorm, pg, ioredis
5. **`src/modules/sessions/`** - Session aggregation service với cronjob
6. **`src/app.module.ts`** - Thêm SessionsModule
7. **`README.md`** - Updated documentation

## 🚀 Hướng dẫn khởi động

### Bước 1: Start Docker Desktop
```bash
# Bạn cần start Docker Desktop trước
# Sau đó chạy:
docker-compose -f docker-compose.kafka.yml up -d
```

### Bước 2: Initialize ClickHouse
```bash
clickhouse-client \
  --host localhost \
  --port 9000 \
  --database observability \
  --user default \
  --password test \
  < database/clickhouse/init.sql
```

### Bước 3: Install & Start NestJS
```bash
# .env đã được tạo
npm install
npm run start:dev
```

## 📊 Kiến trúc đơn giản

```
┌──────────────┐
│ Client Apps  │
└──────┬───────┘
       │
       ▼
┌──────────────┐
│  NestJS API  │ ← POST /api/v1/events/track
│ (Port 3000)  │
└──────┬───────┘
       │
       ▼
┌──────────────┐
│    Kafka     │ ← Topic: video-events
│ (Port 9092)  │
└──────┬───────┘
       │
       ▼
┌──────────────┐
│   Consumer   │ ← Buffer 1000 events → Flush every 5s
└──────┬───────┘
       │
       ▼
┌──────────────┐
│  ClickHouse  │
│ observability│
│              │
│ Tables:      │
│ • playback_  │
│   events     │← Raw events
│              │
│ • watch_     │
│   sessions   │← Aggregated (cronjob every 5min)
└──────────────┘
```

## 🎯 Luồng xử lý

### Event Tracking
1. Client gửi event → NestJS API
2. API validate & publish → Kafka topic `video-events`
3. Consumer đọc từ Kafka → Buffer 1000 events
4. Flush buffer → ClickHouse `playback_events` table

### Session Aggregation (Cronjob)
1. Mỗi 5 phút, cronjob chạy tự động
2. Query `playback_events` (last 10 minutes)
3. Group by `session_id` và calculate metrics:
   - Total watch time
   - Pauses/Resumes/Seeks
   - Scroll behavior
   - Engagement (likes, shares, comments)
   - Exit reason
4. Insert vào `watch_sessions` table

## 📝 Test API

### Test Event Tracking
```bash
curl -X POST http://localhost:3000/api/v1/events/track \
  -H "Content-Type: application/json" \
  -d '{
    "event_id": "550e8400-e29b-41d4-a716-446655440000",
    "user_id": "user_123",
    "video_id": "video_456",
    "session_id": "session_789",
    "event_type": "view_start",
    "position_index": 0,
    "impression_timestamp": "2026-01-21T15:00:00.000Z",
    "device_type": "web",
    "network_type": "wifi",
    "geo_location": "Ho Chi Minh City",
    "time_of_day": 15,
    "day_of_week": 2
  }'
```

### Test View End
```bash
curl -X POST http://localhost:3000/api/v1/events/track \
  -H "Content-Type: application/json" \
  -d '{
    "event_id": "550e8400-e29b-41d4-a716-446655440001",
    "user_id": "user_123",
    "video_id": "video_456",
    "session_id": "session_789",
    "event_type": "view_end",
    "position_index": 0,
    "impression_timestamp": "2026-01-21T15:02:30.000Z",
    "device_type": "web",
    "network_type": "wifi",
    "time_of_day": 15,
    "day_of_week": 2
  }'
```

## 🔍 Verify Data

### Check Events in ClickHouse
```bash
clickhouse-client --host localhost --database observability --user default --password test \
  --query "SELECT * FROM playback_events ORDER BY created_at DESC LIMIT 10"
```

### Check Sessions
```bash
# Wait 5 minutes for cronjob to run, then:
clickhouse-client --host localhost --database observability --user default --password test \
  --query "SELECT * FROM watch_sessions ORDER BY started_at DESC LIMIT 10"
```

### View in Kafka UI
```
http://localhost:8080
```

## 📈 Metrics bạn có thể track

### Event Metrics
- Total events
- Events by type
- Events per user/video
- Events per day/hour

### Session Metrics
- Total watch time
- Valid views (> 300ms)
- Completion rate
- Engagement rate
- Device/Network distribution
- Geographic distribution

## 🎊 Done!

Hệ thống đã được đơn giản hóa và chỉ focus vào:

1. ✅ **Event Tracking** - API nhận events từ client
2. ✅ **Kafka Streaming** - Buffer và process events
3. ✅ **ClickHouse Storage** - Lưu raw events
4. ✅ **Session Aggregation** - Cronjob tổng hợp sessions

**Không có:**
- ❌ User/Video management
- ❌ PostgreSQL
- ❌ Redis caching
- ❌ AI/ML recommendations

**Next Steps:**
1. Start Docker Desktop
2. Start Kafka: `docker-compose -f docker-compose.kafka.yml up -d`
3. Init ClickHouse schema
4. Start NestJS: `npm run start:dev`
5. Test API với curl hoặc Swagger (http://localhost:3000/api)

Enjoy! 🚀
