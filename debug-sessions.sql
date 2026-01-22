-- Check total records
SELECT count() as total_records FROM playback_events;

-- Check timestamp distribution
SELECT 
  min(impression_timestamp) as oldest_event,
  max(impression_timestamp) as newest_event,
  now() as current_time,
  dateDiff('minute', max(impression_timestamp), now()) as minutes_since_last_event
FROM playback_events;

-- Check event types
SELECT 
  event_type,
  count() as count
FROM playback_events
GROUP BY event_type
ORDER BY count DESC;

-- Check records in last 10 minutes
SELECT count() as records_in_last_10_min
FROM playback_events
WHERE impression_timestamp >= now() - INTERVAL 10 MINUTE
  AND impression_timestamp < now();

-- Check records with view_start or view_end
SELECT count() as records_with_view_events
FROM playback_events
WHERE event_type IN ('view_start', 'view_end');

-- Check what would be aggregated (without time filter)
SELECT
  session_id,
  user_id,
  video_id,
  min(impression_timestamp) as started_at,
  max(impression_timestamp) as ended_at,
  count() as event_count,
  groupArray(event_type) as event_types
FROM playback_events
GROUP BY session_id, user_id, video_id
LIMIT 5;
