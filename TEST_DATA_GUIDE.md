# 🧪 Test Data Generation Guide

## Tổng quan

Có 2 scripts để test hệ thống với 100 events đa dạng:

1. **`send-test-events.sh`** - Send trực tiếp 100 events qua API
2. **`generate-test-data.sh`** - Generate JSON file để dùng với batch endpoint

## 📊 Test Data Characteristics

### Diverse Parameters

**Users** (10 variants):
- user_001, user_002, ..., user_010

**Videos** (10 categories):
- video_tech_001 (Technology)
- video_music_002 (Music)
- video_sports_003 (Sports)
- video_cooking_004 (Cooking)
- video_travel_005 (Travel)
- video_gaming_006 (Gaming)
- video_news_007 (News)
- video_education_008 (Education)
- video_entertainment_009 (Entertainment)
- video_fitness_010 (Fitness)

**Event Types** (10 types):
- view_start, view_end, scroll_pass
- like, comment, share, save
- pause, resume, seek

**Devices** (3 types):
- web, ios, android

**Networks** (3 types):
- wifi, 4g, 5g

**Locations** (10 cities in Vietnam):
- Ho Chi Minh City, Hanoi, Da Nang, Can Tho, Hai Phong
- Nha Trang, Hue, Bien Hoa, Vung Tau, Buon Ma Thuot

**Random Values**:
- Position Index: 0-20
- Time of Day: 0-23 (hours)
- Day of Week: 1-7 (1=Monday)
- Scroll Speed: 0-1000ms
- Timestamps: Random within last 7 days

## 🚀 Method 1: Send Events Directly

### Usage

```bash
./scripts/send-test-events.sh
```

### What it does

1. Generates 100 unique events with random parameters
2. Sends each event to `POST /api/v1/events/track`
3. Shows progress with ✅/❌ indicators
4. Displays summary at the end
5. Small 0.1s delay between requests

### Expected Output

```
🚀 Starting to send 100 test events...

✅ Event 1/100: view_start by user_003 on video_tech_001
✅ Event 2/100: like by user_007 on video_music_002
✅ Event 3/100: share by user_001 on video_sports_003
...
✅ Event 100/100: view_end by user_005 on video_cooking_004

=========================================
📊 Test Results:
   Total events sent: 100
   ✅ Successful: 100
   ❌ Failed: 0
=========================================
```

### Verification

```bash
# Count events in ClickHouse
curl -s -u 'default:GBvAJ,wg5w|Ky;Ll' \
  'http://172.16.12.146:8124/?database=observability&query=SELECT+count(*)+FROM+playback_events'

# View sample data
curl -s -u 'default:GBvAJ,wg5w|Ky;Ll' \
  'http://172.16.12.146:8124/?database=observability&query=SELECT+*+FROM+playback_events+LIMIT+10+FORMAT+Pretty'
```

## 📝 Method 2: Generate JSON File

### Usage

```bash
# Generate test data file
./scripts/generate-test-data.sh > test-events.json

# View the file
cat test-events.json | jq '.events | length'
# Output: 100

# Send via batch endpoint
curl -X POST http://localhost:3000/api/v1/events/track-batch \
  -H "Content-Type: application/json" \
  -d @test-events.json
```

### File Structure

```json
{
  "events": [
    {
      "event_id": "550e8400-e29b-41d4-a716-446655440000",
      "user_id": "user_003",
      "video_id": "video_tech_001",
      "session_id": "session_user_003_1737461234_1",
      "event_type": "view_start",
      "position_index": 5,
      "impression_timestamp": "2026-01-21T09:30:00.000Z",
      "scroll_speed_ms": 250,
      "device_type": "ios",
      "network_type": "wifi",
      "geo_location": "Ho Chi Minh City",
      "time_of_day": 15,
      "day_of_week": 2
    },
    ... (99 more events)
  ]
}
```

### Advantages of JSON File Method

- ✅ Can review data before sending
- ✅ Can send all 100 events in one request (faster)
- ✅ Can reuse the same dataset
- ✅ Can modify/customize events easily
- ✅ Good for automated testing

## 🔍 Analysis Queries

After sending test data, analyze with these queries:

### Events by Type
```sql
SELECT 
  event_type, 
  count() as count 
FROM playback_events 
GROUP BY event_type 
ORDER BY count DESC;
```

### Events by User
```sql
SELECT 
  user_id, 
  count() as events,
  countDistinct(video_id) as unique_videos
FROM playback_events 
GROUP BY user_id 
ORDER BY events DESC;
```

### Events by Video
```sql
SELECT 
  video_id, 
  count() as views,
  countDistinct(user_id) as unique_users,
  countIf(event_type = 'like') as likes,
  countIf(event_type = 'share') as shares
FROM playback_events 
GROUP BY video_id 
ORDER BY views DESC;
```

### Events by Device
```sql
SELECT 
  device_type, 
  count() as count,
  round(count() * 100.0 / sum(count()) OVER (), 2) as percentage
FROM playback_events 
GROUP BY device_type 
ORDER BY count DESC;
```

### Events by Time of Day
```sql
SELECT 
  time_of_day as hour, 
  count() as events
FROM playback_events 
GROUP BY time_of_day 
ORDER BY time_of_day;
```

### Events by Location
```sql
SELECT 
  geo_location, 
  count() as events,
  countDistinct(user_id) as unique_users
FROM playback_events 
GROUP BY geo_location 
ORDER BY events DESC;
```

### Hourly Event Distribution
```sql
SELECT 
  toHour(created_at) as hour,
  count() as events
FROM playback_events
WHERE created_at >= now() - INTERVAL 1 DAY
GROUP BY hour
ORDER BY hour;
```

## 🎯 Performance Testing

### Test Throughput

```bash
# Send 100 events and measure time
time ./scripts/send-test-events.sh
```

### Test Batch Performance

```bash
# Generate larger dataset
for i in {1..10}; do
  ./scripts/generate-test-data.sh
done > test-events-1000.json

# Send batch
time curl -X POST http://localhost:3000/api/v1/events/track-batch \
  -H "Content-Type: application/json" \
  -d @test-events-1000.json
```

## 📊 Expected Results

After sending 100 events:

- ✅ 100 events in `playback_events` table
- ✅ ~10 events per user (10 users)
- ✅ ~10 events per video (10 videos)
- ✅ Mix of all event types
- ✅ Mix of all devices and networks
- ✅ Data distributed across last 7 days

## 🧪 Testing Scenarios

### Scenario 1: Basic Functionality
```bash
./scripts/send-test-events.sh
# Verify: SELECT count(*) FROM playback_events
```

### Scenario 2: Batch Processing
```bash
./scripts/generate-test-data.sh > batch-test.json
curl -X POST http://localhost:3000/api/v1/events/track-batch \
  -H "Content-Type: application/json" \
  -d @batch-test.json
```

### Scenario 3: Load Testing
```bash
# Send 1000 events
for i in {1..10}; do
  ./scripts/send-test-events.sh &
done
wait
```

### Scenario 4: Data Diversity Check
```bash
./scripts/send-test-events.sh
# Then run analysis queries above
```

## 🔧 Customization

To customize test data, edit the arrays in the scripts:

```bash
# Edit send-test-events.sh or generate-test-data.sh
USERS=("your_user_1" "your_user_2" ...)
VIDEOS=("your_video_1" "your_video_2" ...)
# ... etc
```

## ✅ Success Criteria

After running tests:

- [ ] 100 events sent successfully
- [ ] No errors in application logs
- [ ] Data visible in ClickHouse
- [ ] Diverse parameters in dataset
- [ ] Events distributed across time
- [ ] All event types present
- [ ] All devices and networks represented

---

**Ready to test!** 🚀

Start with Method 1 to see real-time results:
```bash
./scripts/send-test-events.sh
```
