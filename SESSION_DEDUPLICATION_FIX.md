# Session Deduplication Fix

## ❌ Vấn đề

Cùng một `session_id` bị tạo ra **nhiều lần** trong table `watch_sessions`:

```
session_user_001_1768989660  →  Record 1 (created_at: 10:06:00)
session_user_001_1768989660  →  Record 2 (created_at: 10:08:00)  ❌ DUPLICATE!
```

## 🔍 Nguyên nhân

### Timeline của vấn đề:

```
09:58:00  →  User gửi events (view_start, view_end...)
10:06:00  →  Cron #1 chạy
           →  Query: events từ 09:56 - 10:06 (10 phút)
           →  Tìm thấy session_user_001_1768989660
           →  INSERT vào watch_sessions ✅

10:08:00  →  Cron #2 chạy  
           →  Query: events từ 09:58 - 10:08 (10 phút)  ⚠️ OVERLAP!
           →  Lại tìm thấy session_user_001_1768989660 (vì event vẫn trong window 10 phút)
           →  INSERT lại vào watch_sessions ❌ DUPLICATE!
```

### Lý do kỹ thuật:

1. **Overlapping time window** (10 phút) > **Cron interval** (2 phút)
2. **Không có deduplication** trước khi insert
3. Code có `WHERE session_id NOT IN (...)` nhưng **không được sử dụng**

```typescript
// ❌ Code cũ
const insertQuery = `... WHERE session_id NOT IN (...)`;  // Định nghĩa nhưng...
await this.clickhouseService.insert('watch_sessions', sessions);  // ...không dùng!
```

## ✅ Giải pháp

### Deduplication Logic

**File: `src/modules/sessions/sessions.service.ts`**

```typescript
// ✅ Code mới
if (sessions.length > 0) {
  // 1. Lấy danh sách session IDs cần insert
  const sessionIds = sessions.map(s => s.session_id);
  
  // 2. Query check xem sessions nào đã tồn tại
  const existingSessionsQuery = `
    SELECT DISTINCT session_id 
    FROM watch_sessions 
    WHERE session_id IN (...)
  `;
  const existingSessions = await this.clickhouseService.query(
    existingSessionsQuery,
    params
  );
  
  // 3. Filter ra chỉ những sessions mới
  const existingSessionIds = new Set(existingSessions.map(s => s.session_id));
  const newSessions = sessions.filter(s => !existingSessionIds.has(s.session_id));
  
  // 4. Insert chỉ những sessions mới
  if (newSessions.length > 0) {
    await this.clickhouseService.insert('watch_sessions', newSessions);
    this.logger.log(`Inserted ${newSessions.length} new sessions`);
  }
  
  // 5. Log nếu có sessions bị skip
  if (existingSessionIds.size > 0) {
    this.logger.log(`Filtered out ${existingSessionIds.size} existing sessions`);
  }
}
```

### Flow mới:

```
10:06:00  →  Cron #1
           →  Tìm thấy: [session_A, session_B, session_C]
           →  Check existing: []
           →  Insert: [session_A, session_B, session_C] ✅

10:08:00  →  Cron #2
           →  Tìm thấy: [session_A, session_B, session_D]  (overlap)
           →  Check existing: [session_A, session_B]
           →  Filter: newSessions = [session_D]
           →  Insert: [session_D] ✅
           →  Log: "Filtered out 2 existing sessions"
```

## 📊 Kết quả

### Trước fix:

```sql
SELECT session_id, created_at FROM watch_sessions;

session_user_001_1768989660   2026-01-21 10:06:00
session_user_001_1768989660   2026-01-21 10:08:00  ❌
session_user_002_1768989661   2026-01-21 10:06:00
session_user_002_1768989661   2026-01-21 10:08:00  ❌
```

### Sau fix:

```sql
SELECT session_id, created_at FROM watch_sessions;

session_user_001_1768989660   2026-01-21 10:06:00  ✅ Unique
session_user_002_1768989661   2026-01-21 10:06:00  ✅ Unique
session_user_003_1768989662   2026-01-21 10:08:00  ✅ Unique (new)
```

## 📝 Logs mới

### Khi có duplicates:

```log
[SessionsService] Processing 17 sessions...
[SessionsService] Filtered out 12 existing sessions, inserting 5 new sessions
[SessionsService] Successfully aggregated 5 new sessions in 247ms
```

### Khi tất cả đã tồn tại:

```log
[SessionsService] Processing 17 sessions...
[SessionsService] All sessions already exist, skipping insert
```

### Khi tất cả là mới:

```log
[SessionsService] Processing 17 sessions...
[SessionsService] Successfully aggregated 17 new sessions in 198ms
```

## 🧪 Testing

### 1. Clean existing duplicates

```bash
./scripts/clean-duplicate-sessions.sh
```

### 2. Send test events

```bash
./scripts/send-test-events.sh
```

### 3. Verify aggregation

Đợi cron chạy (mỗi 2 phút) và check logs:

```bash
# Should see:
[SessionsService] Successfully aggregated X new sessions in Yms

# On next run:
[SessionsService] Filtered out X existing sessions, inserting 0 new sessions
# hoặc
[SessionsService] All sessions already exist, skipping insert
```

### 4. Verify database

```bash
# Check for duplicates
curl -s -u 'default:password' \
  'http://host:port/?database=observability&query=
    SELECT session_id, count(*) as cnt 
    FROM watch_sessions 
    GROUP BY session_id 
    HAVING cnt > 1
  '

# Expected: Empty result (no duplicates)
```

## 🎯 Lợi ích

✅ **Không còn duplicates** - Mỗi session chỉ có 1 record

✅ **Performance tốt hơn** - Không insert duplicate data

✅ **Logs rõ ràng** - Biết được bao nhiêu sessions mới vs existing

✅ **Data integrity** - Đảm bảo tính toàn vẹn dữ liệu

## 🔧 Alternative Solutions (không dùng)

### Option 1: UNIQUE constraint

```sql
-- Thêm constraint vào table
ALTER TABLE watch_sessions 
ADD CONSTRAINT unique_session_id UNIQUE (session_id);
```

❌ **Nhược điểm**: 
- ClickHouse không hỗ trợ UNIQUE constraint tốt
- Throw error thay vì skip duplicate

### Option 2: ReplacingMergeTree

```sql
-- Thay đổi engine
CREATE TABLE watch_sessions (
  ...
) ENGINE = ReplacingMergeTree()
ORDER BY session_id;
```

❌ **Nhược điểm**:
- Phức tạp hơn
- Deduplication không real-time
- Cần OPTIMIZE TABLE để merge

### Option 3: Thay đổi time window

```typescript
// Giảm window từ 10 phút xuống 2 phút
WHERE impression_timestamp >= now() - INTERVAL 2 MINUTE
```

❌ **Nhược điểm**:
- Có thể miss late-arriving events
- Window quá ngắn không đủ để aggregate session hoàn chỉnh

## ✅ Solution hiện tại là tốt nhất

**Application-level deduplication** với check before insert:
- ✅ Simple và rõ ràng
- ✅ Performant (sử dụng IN clause với index)
- ✅ Flexible (dễ modify logic)
- ✅ Observable (logs chi tiết)
