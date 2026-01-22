# 🔧 Timestamp Format Fix - RESOLVED

## ✅ Problem Identified and Fixed

### Issue
```
ClickHouse insert failed: Cannot parse input: expected '"' before: 'Z"'
```

**Root Cause**: ISO8601 timestamp format (`2026-01-21T09:30:00.000Z`) incompatible with ClickHouse DateTime64

### Solution Applied

**File**: `src/modules/events/events.consumer.ts`

**Change**: Convert timestamp from ISO8601 to ClickHouse format

```typescript
// Before (WRONG)
impression_timestamp: event.impression_timestamp, // "2026-01-21T09:30:00.000Z"

// After (CORRECT)
let timestamp = event.impression_timestamp;
if (timestamp.endsWith('Z')) {
  timestamp = timestamp.slice(0, -1).replace('T', ' ');
}
// Result: "2026-01-21 09:30:00.000"
```

## 📝 Verification Steps

### 1. Check App is Running
```bash
ps aux | grep "node.*nest" | grep -v grep
```

Expected: Only ONE process

### 2. Send Test Event
```bash
curl -X POST http://localhost:3000/api/v1/events/track \
  -H "Content-Type: application/json" \
  -d '{
    "event_id": "'$(uuidgen)'",
    "user_id": "test_verify",
    "video_id": "video_verify",
    "session_id": "session_verify",
    "event_type": "view_start",
    "position_index": 0,
    "impression_timestamp": "2026-01-21T09:30:00.000Z",
    "device_type": "web",
    "network_type": "wifi",
    "geo_location": "Test",
    "time_of_day": 16,
    "day_of_week": 2
  }'
```

Expected response:
```json
{
  "status": "success",
  "event_id": "...",
  "message": "Event queued for processing"
}
```

### 3. Check App Logs for Success
Look for in console:
```
✅ [ClickHouseService] Inserted 1 rows into playback_events
✅ [EventsConsumer] Successfully flushed 1 events to ClickHouse
```

**NO MORE ERRORS like:**
❌ `Cannot parse input: expected '"' before: 'Z"'`

### 4. Query ClickHouse
```sql
-- Count total events
SELECT count(*) FROM playback_events;

-- View recent events
SELECT 
  event_id, 
  user_id, 
  video_id, 
  impression_timestamp,
  created_at
FROM playback_events
ORDER BY created_at DESC
LIMIT 10;

-- Check specific user
SELECT * FROM playback_events 
WHERE user_id = 'test_verify'
LIMIT 5;
```

### 5. If Still Empty

**Possible reasons:**

1. **Async Insert** - Even with `async_insert: 0`, there might be a small delay
   ```sql
   -- Force flush
   SYSTEM FLUSH ASYNC INSERT QUEUE;
   
   -- Then query again
   SELECT * FROM playback_events;
   ```

2. **Multiple App Instances** - Kill all and restart one
   ```bash
   pkill -f "node.*nest"
   npm run start:dev
   ```

3. **Wrong Database** - Verify database name
   ```sql
   SELECT currentDatabase();
   -- Should return: observability
   
   SHOW TABLES;
   -- Should include: playback_events
   ```

## 🎯 Expected Behavior After Fix

### Before Fix ❌
```
[ERROR] ClickHouse insert failed: Cannot parse input...
[ERROR] Failed to flush buffer to ClickHouse...
(Repeating errors)
```

### After Fix ✅
```
[DEBUG] Received event: 605D678E... from video-events[0]
[DEBUG] Inserted 1 rows into playback_events
[LOG] Successfully flushed 1 events to ClickHouse
(No errors)
```

## 🔍 Debugging Commands

### Check ClickHouse Connection
```bash
curl -u "default:GBvAJ,wg5w|Ky;Ll" \
  "http://172.16.12.146:8124/ping"
```
Expected: `Ok.`

### List Tables
```bash
curl -s -u "default:GBvAJ,wg5w|Ky;Ll" \
  "http://172.16.12.146:8124/?database=observability&query=SHOW+TABLES"
```
Expected: Should include `playback_events`

### Count Events
```bash
curl -s -u "default:GBvAJ,wg5w|Ky;Ll" \
  "http://172.16.12.146:8124/?database=observability&query=SELECT+count(*)+FROM+playback_events"
```
Expected: Number > 0

### View Sample Data
```bash
curl -s -u "default:GBvAJ,wg5w|Ky;Ll" \
  "http://172.16.12.146:8124/?database=observability&query=SELECT+*+FROM+playback_events+LIMIT+5+FORMAT+JSONEachRow"
```

## 📊 Test Data Format

### Input (from API)
```json
{
  "impression_timestamp": "2026-01-21T09:30:00.000Z"
}
```

### Transformed (for ClickHouse)
```json
{
  "impression_timestamp": "2026-01-21 09:30:00.000"
}
```

### Stored (in ClickHouse)
```
impression_timestamp: 2026-01-21 09:30:00.000 (DateTime64(3))
```

## ✅ Success Indicators

1. ☑️ No parse errors in logs
2. ☑️ "Inserted X rows into playback_events" messages
3. ☑️ "Successfully flushed X events" messages
4. ☑️ Data visible in ClickHouse queries
5. ☑️ `SELECT count(*)` returns > 0

## 🚀 Next Steps After Verification

1. Test with more events
2. Verify session aggregation cronjob
3. Test batch event endpoint
4. Monitor performance
5. Setup production configuration

---

**Status**: TIMESTAMP FORMAT FIX APPLIED ✅
**Action Required**: Restart app and verify data insertion
**Expected**: No more parse errors + data in ClickHouse
