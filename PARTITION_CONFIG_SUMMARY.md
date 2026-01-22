# Kafka Partition Configuration - Summary

## ✅ Hoàn thành

### 1. Cấu hình số partitions trong .env

**File: `.env` và `.env.example`**
```bash
KAFKA_PARTITIONS=10  # Control số lượng partitions
```

### 2. Partition Key Strategy: `user_id:video_id`

**File: `src/modules/events/events.producer.ts`**

#### Trước:
```typescript
// Chỉ dùng user_id làm key
key: msg.user_id || null
```

#### Sau:
```typescript
// Dùng user_id + video_id làm key
key: msg.user_id && msg.video_id 
  ? `${msg.user_id}:${msg.video_id}` 
  : msg.user_id || null
```

### 3. Lợi ích

✅ **Event Ordering**: Cùng user xem cùng video → cùng partition → xử lý tuần tự

```
user_001:video_tech_001 → Partition 3
├─ view_start   (10:00:00)
├─ pause        (10:00:15)
├─ resume       (10:00:30)
└─ view_end     (10:02:00)

✅ Thứ tự events được đảm bảo!
```

✅ **Load Balancing**: Hash-based distribution đảm bảo phân tán đều

```
10 partitions × N consumers = scale tốt
```

✅ **Session Aggregation**: Không bị race condition khi aggregate sessions

```sql
-- Events trong session luôn theo thứ tự đúng
SELECT min(impression_timestamp), max(impression_timestamp)
FROM playback_events
GROUP BY session_id, user_id, video_id
```

## 🔧 Cách sử dụng

### Bước 1: Cấu hình partitions

```bash
# Chỉnh file .env
KAFKA_PARTITIONS=10  # hoặc 20, 30 tùy nhu cầu
```

### Bước 2: Tạo topic với số partitions mong muốn

```bash
# Chạy script
./scripts/create-kafka-topic.sh
```

### Bước 3: Gửi events (tự động sử dụng key)

```bash
# Test với script
./scripts/send-test-events.sh
```

Logs sẽ hiển thị:
```
Event sent to topic video-events: event_xxx with key: user_001:video_tech_001
Event sent to topic video-events: event_yyy with key: user_002:video_music_002
...
```

## 📋 Files Changed

1. ✅ `.env` - Added `KAFKA_PARTITIONS=10`
2. ✅ `.env.example` - Added `KAFKA_PARTITIONS=10`
3. ✅ `src/modules/events/events.producer.ts` - Updated key to `user_id:video_id`
4. ✅ `scripts/create-kafka-topic.sh` - Script to create topic with partitions
5. ✅ `KAFKA_PARTITIONING.md` - Documentation chi tiết

## 🧪 Testing

### Kiểm tra logs

Sau khi restart app, khi gửi event sẽ thấy:

```log
[EventsProducer] Event sent to topic video-events: event_123 with key: user_005:video_gaming_006
```

### Verify partition distribution

```bash
# Check topic details
docker exec -it kafka kafka-topics.sh \
  --describe \
  --bootstrap-server localhost:9092 \
  --topic video-events

# Expected output:
Topic: video-events    PartitionCount: 10    ReplicationFactor: 1
```

### Monitor messages per partition

```bash
docker exec -it kafka kafka-run-class.sh \
  kafka.tools.GetOffsetShell \
  --broker-list localhost:9092 \
  --topic video-events
```

## 📚 Tài liệu tham khảo

Xem chi tiết trong: **`KAFKA_PARTITIONING.md`**

- Partition strategy explained
- Key format và design
- Best practices
- Monitoring guide
- Troubleshooting

## 🚀 Next Steps

1. ✅ Cấu hình `.env` với số partitions mong muốn
2. ✅ Tạo/update topic với script
3. ✅ Test gửi events và check logs
4. ✅ Monitor partition distribution
5. ⏩ Scale consumers theo số partitions nếu cần
