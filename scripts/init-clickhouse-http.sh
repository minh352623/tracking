#!/bin/bash

# Initialize ClickHouse Database via HTTP Interface
# This script creates necessary tables using curl

set -e

# ClickHouse connection parameters from .env or defaults
CLICKHOUSE_HOST="${CLICKHOUSE_HOST:-172.16.12.146}"
CLICKHOUSE_PORT="${CLICKHOUSE_PORT:-8124}"
CLICKHOUSE_DB="${CLICKHOUSE_DB:-observability}"
CLICKHOUSE_USER="${CLICKHOUSE_USER:-default}"
CLICKHOUSE_PASSWORD="${CLICKHOUSE_PASSWORD:-GBvAJ,wg5w|Ky;Ll}"

CLICKHOUSE_URL="http://${CLICKHOUSE_HOST}:${CLICKHOUSE_PORT}"

echo "🔧 Initializing ClickHouse Database..."
echo "📍 URL: $CLICKHOUSE_URL"
echo "📦 Database: $CLICKHOUSE_DB"
echo "👤 User: $CLICKHOUSE_USER"
echo ""

# Check if ClickHouse is accessible
echo "✓ Checking ClickHouse connection..."
RESPONSE=$(curl -s --max-time 10 -u "${CLICKHOUSE_USER}:${CLICKHOUSE_PASSWORD}" "${CLICKHOUSE_URL}/ping" || echo "error")

if [ "$RESPONSE" != "Ok." ]; then
  echo "❌ Error: Cannot connect to ClickHouse at $CLICKHOUSE_URL"
  echo "Response: $RESPONSE"
  echo "Please ensure ClickHouse is running and credentials are correct"
  exit 1
fi

echo "✓ ClickHouse connection successful"
echo ""

# Function to execute SQL
execute_sql() {
  local sql="$1"
  curl -s --max-time 30 \
    -u "${CLICKHOUSE_USER}:${CLICKHOUSE_PASSWORD}" \
    "${CLICKHOUSE_URL}/?database=${CLICKHOUSE_DB}" \
    --data-binary "$sql"
}

# Create playback_events table
echo "📝 Creating playback_events table..."
execute_sql "DROP TABLE IF EXISTS playback_events"
execute_sql "
CREATE TABLE IF NOT EXISTS playback_events (
    event_id UUID,
    user_id String,
    video_id String,
    session_id String,
    event_type Enum8(
        'view_start' = 1,
        'view_end' = 2,
        'scroll_pass' = 3,
        'like' = 4,
        'comment' = 5,
        'share' = 6,
        'follow_creator' = 7,
        'save' = 8,
        'report' = 9,
        'pause' = 10,
        'resume' = 11,
        'seek' = 12
    ),
    position_index Int32,
    impression_timestamp DateTime64(3),
    scroll_speed_ms Float32 DEFAULT 0,
    device_type Enum8('ios' = 1, 'android' = 2, 'web' = 3),
    network_type Enum8('wifi' = 1, '4g' = 2, '5g' = 3, 'other' = 4),
    geo_location String DEFAULT '',
    time_of_day Int8,
    day_of_week Int8,
    created_at DateTime DEFAULT now()
) ENGINE = MergeTree()
PARTITION BY toYYYYMM(impression_timestamp)
ORDER BY (user_id, impression_timestamp, event_type)
SETTINGS index_granularity = 8192
"

echo "✓ playback_events table created"

# Create watch_sessions table
echo "📝 Creating watch_sessions table..."
execute_sql "DROP TABLE IF EXISTS watch_sessions"
execute_sql "
CREATE TABLE IF NOT EXISTS watch_sessions (
    session_id String,
    user_id String,
    video_id String,
    started_at DateTime,
    ended_at DateTime,
    total_watch_time_ms Int32,
    is_finished Boolean DEFAULT false,
    video_duration_ms Int32 DEFAULT 0,
    effective_watch_time_ms Int32,
    num_pauses Int16 DEFAULT 0,
    num_resumes Int16 DEFAULT 0,
    num_seeks Int16 DEFAULT 0,
    num_replays Int16 DEFAULT 0,
    scrolled_in Boolean DEFAULT false,
    scrolled_out Boolean DEFAULT false,
    exit_reason Enum8(
        'scroll' = 1,
        'end_video' = 2,
        'close_app' = 3,
        'click_other' = 4
    ),
    watch_time_ratio Float32 DEFAULT 0,
    is_valid_view Boolean DEFAULT false,
    has_engagement Boolean DEFAULT false,
    created_at DateTime DEFAULT now()
) ENGINE = MergeTree()
PARTITION BY toYYYYMM(started_at)
ORDER BY (user_id, started_at)
SETTINGS index_granularity = 8192
"

echo "✓ watch_sessions table created"

echo ""
echo "📊 Verifying tables..."

# List tables
TABLES=$(execute_sql "SHOW TABLES")
echo "Tables in database '$CLICKHOUSE_DB':"
echo "$TABLES"

echo ""
echo "🎉 ClickHouse database initialization complete!"
echo ""
echo "You can verify with:"
echo "  curl '${CLICKHOUSE_URL}/?database=${CLICKHOUSE_DB}&query=SHOW+TABLES'"
echo ""
echo "Next steps:"
echo "  1. Start Kafka: docker-compose -f docker-compose.kafka.yml up -d"
echo "  2. Start NestJS: npm run start:dev"
echo "  3. Test API: curl http://localhost:3000/api/v1/events/stats"
