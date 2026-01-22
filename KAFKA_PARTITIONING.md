# Kafka Partitioning Strategy

## Cấu hình Partitions

### Environment Variables

```bash
# .env
KAFKA_PARTITIONS=10  # Số lượng partitions cho topic video-events
```

## Partition Key Strategy

### Key Format: `user_id:video_id`

**Tại sao sử dụng key này?**

1. **Event Ordering**: Tất cả events của cùng một user xem cùng một video sẽ vào cùng một partition
2. **Consistency**: Đảm bảo thứ tự events được giữ nguyên (view_start → pause → resume → view_end)
3. **Session Integrity**: Các events trong cùng một session luôn được xử lý tuần tự

### Ví dụ

```typescript
// Event 1: user_001 xem video_tech_001
{
  key: "user_001:video_tech_001",
  value: { event_type: "view_start", ... }
}
// → Partition 3

// Event 2: user_001 xem video_tech_001 (cùng key)
{
  key: "user_001:video_tech_001", 
  value: { event_type: "pause", ... }
}
// → Partition 3 (cùng partition!)

// Event 3: user_001 xem video_music_002 (khác video)
{
  key: "user_001:video_music_002",
  value: { event_type: "view_start", ... }
}
// → Partition 7 (có thể khác partition)

// Event 4: user_002 xem video_tech_001 (khác user)
{
  key: "user_002:video_tech_001",
  value: { event_type: "view_start", ... }
}
// → Partition 5 (có thể khác partition)
```

## Partition Distribution

Kafka sử dụng **hash-based partitioning**:

```
partition = hash(key) % number_of_partitions
```

### Ví dụ với 10 partitions:

- `user_001:video_tech_001` → hash → Partition 3
- `user_001:video_music_002` → hash → Partition 7
- `user_002:video_tech_001` → hash → Partition 5
- ...

## Lợi ích

### 1. **Event Ordering Guarantee**
```
Session: user_005 xem video_gaming_006

Timeline:
10:00:00 → view_start    (key: user_005:video_gaming_006) → Partition 2
10:00:15 → pause         (key: user_005:video_gaming_006) → Partition 2
10:00:30 → resume        (key: user_005:video_gaming_006) → Partition 2
10:02:00 → view_end      (key: user_005:video_gaming_006) → Partition 2

✅ Tất cả events trong cùng partition → Consumer xử lý tuần tự
```

### 2. **Load Balancing**
```
10 partitions × N consumers = phân tán tải đều

User A xem Video 1 → Partition 2 → Consumer Group 1
User B xem Video 2 → Partition 5 → Consumer Group 2
User C xem Video 3 → Partition 8 → Consumer Group 3
```

### 3. **Scalability**
```
Tăng partitions = tăng throughput

5 partitions  → max 5 consumers  → 5x throughput
10 partitions → max 10 consumers → 10x throughput
20 partitions → max 20 consumers → 20x throughput
```

## Session Aggregation Impact

Với partition key `user_id:video_id`:

```sql
-- Session aggregation query sẽ chính xác hơn
SELECT
  session_id,
  user_id,
  video_id,
  min(impression_timestamp) as started_at,
  max(impression_timestamp) as ended_at,
  ...
FROM playback_events
GROUP BY session_id, user_id, video_id

-- ✅ Events được xử lý tuần tự trong partition
-- ✅ Không bị race condition khi aggregate
-- ✅ Timestamp ordering đảm bảo đúng
```

## Cách sử dụng

### 1. Tạo topic với số partitions mong muốn

```bash
# Chỉnh sửa .env
KAFKA_PARTITIONS=10

# Tạo topic
chmod +x scripts/create-kafka-topic.sh
./scripts/create-kafka-topic.sh
```

### 2. Producer tự động sử dụng key

```typescript
// Code trong EventsProducer đã được cập nhật
await eventsProducer.sendEvent(topic, {
  user_id: 'user_001',
  video_id: 'video_tech_001',
  event_type: 'view_start',
  ...
});

// Kafka sẽ tự động:
// 1. Tạo key: "user_001:video_tech_001"
// 2. Hash key để chọn partition
// 3. Gửi message đến partition đó
```

### 3. Consumer xử lý tuần tự

```typescript
// Consumer trong cùng group sẽ xử lý các partitions khác nhau
// Nhưng trong 1 partition, events luôn được xử lý theo thứ tự

Consumer 1 → Partitions [0, 1, 2]
Consumer 2 → Partitions [3, 4, 5]
Consumer 3 → Partitions [6, 7, 8, 9]
```

## Best Practices

### 1. **Chọn số partitions phù hợp**

```bash
# Development
KAFKA_PARTITIONS=3

# Staging
KAFKA_PARTITIONS=10

# Production (high traffic)
KAFKA_PARTITIONS=30
```

**Rule of thumb**: 
- Số partitions ≥ số consumers dự kiến
- Tăng partitions nếu throughput không đủ
- Không nên quá nhiều (overhead management)

### 2. **Monitor partition distribution**

```bash
# Check topic details
kafka-topics.sh --describe --topic video-events

# Check consumer lag per partition
kafka-consumer-groups.sh --describe --group tracking-consumer-group
```

### 3. **Key design considerations**

✅ **Good**: `user_id:video_id`
- Đảm bảo session events cùng partition
- Load balancing tốt
- Dễ debug

❌ **Bad**: chỉ `user_id`
- User xem nhiều video → nhiều events vào 1 partition
- Load balancing không đều

❌ **Bad**: random/null key
- Events phân tán ngẫu nhiên
- Mất thứ tự events
- Không aggregate được chính xác

## Monitoring

### Check partition metrics

```bash
# Xem số messages trong mỗi partition
docker exec -it kafka kafka-run-class.sh \
  kafka.tools.GetOffsetShell \
  --broker-list localhost:9092 \
  --topic video-events

# Output:
# video-events:0:1234
# video-events:1:1189
# video-events:2:1256
# video-events:3:1201
# ...
```

### Ideal distribution
```
Partition 0: ~1200 messages
Partition 1: ~1150 messages
Partition 2: ~1250 messages
...

✅ Các partitions có số message tương đương nhau
```

### Unbalanced distribution warning
```
Partition 0: 5000 messages  ⚠️ Too high
Partition 1: 200 messages
Partition 2: 150 messages
...

❌ Key design có vấn đề (ví dụ: hot key)
```

## Troubleshooting

### Problem: Messages không theo thứ tự

**Nguyên nhân**: Key không đúng hoặc null

**Solution**:
```typescript
// Check logs xem key có được set đúng không
this.logger.debug(`Event sent with key: ${messageKey}`);

// Verify key format
Expected: "user_001:video_tech_001"
Not: null, undefined, "user_001"
```

### Problem: Partition không balanced

**Nguyên nhân**: Hot key (một số user/video quá hot)

**Solution**:
```bash
# Tăng số partitions
KAFKA_PARTITIONS=20  # từ 10 lên 20

# Tạo lại topic hoặc add partitions
kafka-topics.sh --alter --topic video-events --partitions 20
```

### Problem: Consumer lag cao

**Nguyên nhân**: Không đủ consumers

**Solution**:
```bash
# Tăng số consumers (max = số partitions)
# Với 10 partitions, có thể chạy tối đa 10 consumers
```
