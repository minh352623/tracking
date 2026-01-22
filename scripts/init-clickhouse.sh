#!/bin/bash

# Initialize ClickHouse Database for Video Event Tracking
# This script creates necessary tables in ClickHouse

set -e

# ClickHouse connection parameters
CLICKHOUSE_HOST="${CLICKHOUSE_HOST:-localhost}"
CLICKHOUSE_PORT="${CLICKHOUSE_PORT:-9000}"
CLICKHOUSE_DB="${CLICKHOUSE_DB:-observability}"
CLICKHOUSE_USER="${CLICKHOUSE_USER:-default}"
CLICKHOUSE_PASSWORD="${CLICKHOUSE_PASSWORD:-test}"

echo "🔧 Initializing ClickHouse Database..."
echo "📍 Host: $CLICKHOUSE_HOST:$CLICKHOUSE_PORT"
echo "📦 Database: $CLICKHOUSE_DB"
echo "👤 User: $CLICKHOUSE_USER"
echo ""

# Check if ClickHouse is accessible
echo "✓ Checking ClickHouse connection..."
clickhouse-client \
  --host "$CLICKHOUSE_HOST" \
  --port "$CLICKHOUSE_PORT" \
  --user "$CLICKHOUSE_USER" \
  --password "$CLICKHOUSE_PASSWORD" \
  --query "SELECT 1" > /dev/null 2>&1

if [ $? -ne 0 ]; then
  echo "❌ Error: Cannot connect to ClickHouse"
  echo "Please ensure ClickHouse is running and credentials are correct"
  exit 1
fi

echo "✓ ClickHouse connection successful"
echo ""

# Execute init script
echo "📝 Creating tables..."
clickhouse-client \
  --host "$CLICKHOUSE_HOST" \
  --port "$CLICKHOUSE_PORT" \
  --database "$CLICKHOUSE_DB" \
  --user "$CLICKHOUSE_USER" \
  --password "$CLICKHOUSE_PASSWORD" \
  --multiquery < database/clickhouse/init.sql

if [ $? -eq 0 ]; then
  echo "✓ Tables created successfully"
else
  echo "❌ Error creating tables"
  exit 1
fi

echo ""
echo "📊 Verifying tables..."

# List tables
TABLES=$(clickhouse-client \
  --host "$CLICKHOUSE_HOST" \
  --port "$CLICKHOUSE_PORT" \
  --database "$CLICKHOUSE_DB" \
  --user "$CLICKHOUSE_USER" \
  --password "$CLICKHOUSE_PASSWORD" \
  --query "SHOW TABLES")

echo "Tables in database '$CLICKHOUSE_DB':"
echo "$TABLES"

echo ""
echo "🎉 ClickHouse database initialization complete!"
echo ""
echo "Next steps:"
echo "  1. Start Kafka: docker-compose -f docker-compose.kafka.yml up -d"
echo "  2. Start NestJS: npm run start:dev"
echo "  3. Test API: http://localhost:3000/api"
