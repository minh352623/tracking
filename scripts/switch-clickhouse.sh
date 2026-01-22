#!/bin/bash

# Script to switch between local and remote ClickHouse

MODE=$1

if [ -z "$MODE" ]; then
  echo "Usage: ./scripts/switch-clickhouse.sh [local|remote]"
  exit 1
fi

if [ "$MODE" == "local" ]; then
  echo "🔧 Switching to LOCAL ClickHouse (localhost:8123)..."
  cat > .env << 'EOF'
# Environment Configuration for Video Event Tracking System

# ==================== ClickHouse (LOCAL) ====================
CLICKHOUSE_HOST=localhost
CLICKHOUSE_PORT=8123
CLICKHOUSE_DB=observability
CLICKHOUSE_USER=default
CLICKHOUSE_PASSWORD=test

# ==================== Kafka ====================
KAFKA_BROKER=localhost:9092
KAFKA_CLIENT_ID=video-tracking-service
KAFKA_GROUP_ID=tracking-consumer-group

# Kafka Topics
KAFKA_TOPIC_VIDEO_EVENTS=video-events

# ==================== Application ====================
NODE_ENV=development
PORT=3000
API_PREFIX=api/v1

# ==================== Logging ====================
LOG_LEVEL=debug

# ==================== Batch Processing ====================
EVENT_BUFFER_SIZE=1000
EVENT_FLUSH_INTERVAL_MS=5000

# ==================== Session Aggregation ====================
SESSION_AGGREGATION_INTERVAL=*/5 * * * *
EOF
  echo "✅ Switched to LOCAL ClickHouse"
  echo "📍 Host: localhost:8123"
  
elif [ "$MODE" == "remote" ]; then
  echo "🔧 Switching to REMOTE ClickHouse..."
  cat > .env << 'EOF'
# Environment Configuration for Video Event Tracking System

# ==================== ClickHouse (REMOTE) ====================
CLICKHOUSE_HOST=too8csscoc4wgckkwc44wso0.blocktrend.xyz
CLICKHOUSE_PORT=8123
CLICKHOUSE_DB=observability
CLICKHOUSE_USER=default
CLICKHOUSE_PASSWORD="GBvAJ,wg5w|Ky;Ll"

# ==================== Kafka ====================
KAFKA_BROKER=localhost:9092
KAFKA_CLIENT_ID=video-tracking-service
KAFKA_GROUP_ID=tracking-consumer-group

# Kafka Topics
KAFKA_TOPIC_VIDEO_EVENTS=video-events

# ==================== Application ====================
NODE_ENV=development
PORT=3000
API_PREFIX=api/v1

# ==================== Logging ====================
LOG_LEVEL=debug

# ==================== Batch Processing ====================
EVENT_BUFFER_SIZE=1000
EVENT_FLUSH_INTERVAL_MS=5000

# ==================== Session Aggregation ====================
SESSION_AGGREGATION_INTERVAL=*/5 * * * *
EOF
  echo "✅ Switched to REMOTE ClickHouse"
  echo "📍 Host: too8csscoc4wgckkwc44wso0.blocktrend.xyz:8123"
  
else
  echo "❌ Invalid mode: $MODE"
  echo "Usage: ./scripts/switch-clickhouse.sh [local|remote]"
  exit 1
fi

echo ""
echo "⚠️  Please restart the application for changes to take effect:"
echo "   Ctrl+C to stop"
echo "   npm run start:dev"
