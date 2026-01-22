# 🚀 Setup Guide - Video Event Tracking System

## Yêu cầu hệ thống

- ✅ **ClickHouse** - Đang chạy tại `localhost:8123` (port HTTP) hoặc `localhost:9000` (port native)
- ✅ **Docker** - Để chạy Kafka
- ✅ **Node.js** >= 18.x

## 📋 Checklist trước khi bắt đầu

### 1. Kiểm tra ClickHouse

```bash
# Kiểm tra ClickHouse đang chạy (HTTP port)
curl http://localhost:8123/ping

# Hoặc kiểm tra native port (nếu có clickhouse-client)
clickhouse-client --query "SELECT 1"
```

**Kết quả mong đợi**: `Ok.` hoặc `1`

**Nếu ClickHouse chưa chạy**:
- macOS: `brew services start clickhouse`
- Linux: `sudo service clickhouse-server start`
- Docker: `docker run -d -p 8123:8123 -p 9000:9000 clickhouse/clickhouse-server`

### 2. Kiểm tra Docker

```bash
docker --version
docker ps
```

## 🔧 Setup từng bước

### Bước 1: Clone/Directory Setup

```bash
cd /Users/tekix/Documents/company/my-ctu/messages/tracking-event
```

### Bước 2: Install Dependencies

```bash
npm install
```

Hoặc dùng Makefile:
```bash
make install
```

### Bước 3: Khởi động Kafka

```bash
docker-compose -f docker-compose.kafka.yml up -d
```

Hoặc:
```bash
make start-kafka
```

**Verify Kafka đang chạy**:
```bash
docker-compose -f docker-compose.kafka.yml ps
```

Expected output:
```
NAME        SERVICE     STATUS      PORTS
kafka       kafka       running     0.0.0.0:9092->9092/tcp
kafka-ui    kafka-ui    running     0.0.0.0:8080->8080/tcp
zookeeper   zookeeper   running     0.0.0.0:2181->2181/tcp
```

### Bước 4: Initialize ClickHouse Database

**Cách 1: Sử dụng script HTTP (Khuyến nghị)**

```bash
chmod +x scripts/init-clickhouse-http.sh
./scripts/init-clickhouse-http.sh
```

**Cách 2: Sử dụng clickhouse-client (nếu có)**

```bash
chmod +x scripts/init-clickhouse.sh
./scripts/init-clickhouse.sh
```

**Cách 3: Sử dụng Makefile**

```bash
make init-db
```

**Cách 4: Manual SQL Execution**

```bash
# Đọc file SQL và execute
cat database/clickhouse/init.sql | while IFS= read -r line; do
  curl "http://localhost:8123/?database=observability&user=default&password=test" \
    --data-binary "$line"
done
```

**Verify tables đã được tạo**:
```bash
curl "http://localhost:8123/?database=observability&query=SHOW+TABLES"
```

Expected output:
```
playback_events
watch_sessions
```

### Bước 5: Start NestJS Application

```bash
npm run start:dev
```

Hoặc:
```bash
make start-app
```

**Application logs sẽ hiển thị**:
```
[Nest] LOG [NestFactory] Starting Nest application...
[Nest] LOG [ClickHouseService] ClickHouse client initialized
[Nest] LOG [EventsProducer] Kafka producer connected successfully
[Nest] LOG [EventsConsumer] Kafka consumer started listening
[Nest] LOG [Bootstrap] 🚀 Application is running on: http://localhost:3000
[Nest] LOG [Bootstrap] 📚 Swagger documentation: http://localhost:3000/api
```

## ✅ Verification

### 1. Check API Health

```bash
curl http://localhost:3000/api/v1/events/stats
```

Expected:
```json
{
  "producer_connected": true,
  "topic": "video-events"
}
```

### 2. Send Test Event

```bash
curl -X POST http://localhost:3000/api/v1/events/track \
  -H "Content-Type: application/json" \
  -d '{
    "event_id": "550e8400-e29b-41d4-a716-446655440000",
    "user_id": "test_user",
    "video_id": "test_video",
    "session_id": "test_session_1",
    "event_type": "view_start",
    "position_index": 0,
    "impression_timestamp": "2026-01-21T08:00:00.000Z",
    "device_type": "web",
    "network_type": "wifi",
    "geo_location": "Ho Chi Minh City",
    "time_of_day": 15,
    "day_of_week": 2
  }'
```

Hoặc dùng Makefile:
```bash
make test-api
```

Expected response:
```json
{
  "status": "success",
  "event_id": "550e8400-e29b-41d4-a716-446655440000",
  "message": "Event queued for processing"
}
```

### 3. Verify Event in ClickHouse

```bash
curl "http://localhost:8123/?database=observability&query=SELECT+*+FROM+playback_events+LIMIT+10"
```

Hoặc:
```bash
make check-events
```

### 4. Check Kafka UI

Mở browser: http://localhost:8080

- Vào Topics → `video-events`
- Kiểm tra Messages

## 🎯 Complete Setup Command

Chạy tất cả setup trong một lệnh:

```bash
make setup
```

Lệnh này sẽ:
1. Start Kafka
2. Initialize ClickHouse
3. Install npm dependencies

Sau đó chỉ cần:
```bash
make start-app
```

## 🐛 Troubleshooting

### Issue 1: ClickHouse connection failed

**Triệu chứng**:
```
❌ Error: Cannot connect to ClickHouse at http://localhost:8123
```

**Giải pháp**:
```bash
# Kiểm tra ClickHouse
ps aux | grep clickhouse

# Nếu chưa chạy
brew services start clickhouse  # macOS
# hoặc
sudo service clickhouse-server start  # Linux
```

### Issue 2: Kafka connection error

**Triệu chứng**:
```
[kafkajs] ERROR Connection error: ECONNREFUSED
```

**Giải pháp**:
```bash
# Restart Kafka
docker-compose -f docker-compose.kafka.yml restart kafka

# Hoặc clean start
make clean-kafka
make start-kafka
```

### Issue 3: Tables not found

**Triệu chứng**:
```
[ClickHouseService] ClickHouse insert failed: Table doesn't exist
```

**Giải pháp**:
```bash
# Re-run init script
./scripts/init-clickhouse-http.sh

# Verify tables
curl "http://localhost:8123/?database=observability&query=SHOW+TABLES"
```

### Issue 4: Permission denied on scripts

**Giải pháp**:
```bash
chmod +x scripts/*.sh
```

## 📊 Monitoring Commands

```bash
# View Kafka logs
docker-compose -f docker-compose.kafka.yml logs -f kafka

# View application logs
# (logs are shown in terminal where you ran npm run start:dev)

# Check recent events
make check-events

# Check recent sessions (after 5+ minutes)
make check-sessions

# Open Kafka UI
make kafka-ui

# Open Swagger
make swagger
```

## 🎓 Next Steps

1. ✅ Setup complete
2. 📝 Read API docs: http://localhost:3000/api
3. 🧪 Send test events
4. 📊 Monitor in Kafka UI: http://localhost:8080
5. ⏰ Wait 5 minutes for session aggregation cronjob
6. 🔍 Check aggregated sessions in ClickHouse

## 📖 Available Make Commands

```bash
make help             # Show all commands
make setup            # Complete setup
make start-kafka      # Start Kafka
make stop-kafka       # Stop Kafka
make init-db          # Initialize ClickHouse
make start-app        # Start NestJS
make test-api         # Test API
make check-events     # View events
make check-sessions   # View sessions
make kafka-ui         # Open Kafka UI
make swagger          # Open Swagger docs
```

## 🎉 Success Checklist

- [ ] ClickHouse responding at http://localhost:8123/ping
- [ ] Kafka running (check with `docker ps`)
- [ ] Tables created in ClickHouse (playback_events, watch_sessions)
- [ ] NestJS app started successfully
- [ ] Can send test event via API
- [ ] Event appears in ClickHouse
- [ ] Kafka UI accessible at http://localhost:8080
- [ ] Swagger docs at http://localhost:3000/api

If all checked, you're ready to track events! 🚀
