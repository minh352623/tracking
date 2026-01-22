#!/bin/bash

# Clean duplicate sessions from watch_sessions table

# Load environment
if [ -f .env ]; then
  export $(cat .env | grep -v '^#' | xargs)
fi

CLICKHOUSE_URL="${CLICKHOUSE_PROTOCOL}://${CLICKHOUSE_HOST}:${CLICKHOUSE_PORT}"
AUTH="${CLICKHOUSE_USER}:${CLICKHOUSE_PASSWORD}"

echo "🧹 Cleaning duplicate sessions from watch_sessions table..."
echo ""

# Delete all records from watch_sessions (to start fresh)
echo "1. Truncating watch_sessions table..."
curl -s -u "$AUTH" "$CLICKHOUSE_URL/?database=$CLICKHOUSE_DB" \
  --data-binary "TRUNCATE TABLE watch_sessions"

echo "✅ watch_sessions table truncated"
echo ""

# Verify
echo "2. Verifying..."
COUNT=$(curl -s -u "$AUTH" "$CLICKHOUSE_URL/?database=$CLICKHOUSE_DB&query=SELECT+count(*)+FROM+watch_sessions")
echo "   Current watch_sessions count: $COUNT"
echo ""

echo "✅ Done! Ready for fresh aggregation."
echo ""
echo "Next steps:"
echo "  1. Wait for cron job to run (every 2 minutes)"
echo "  2. Or send new test events: ./scripts/send-test-events.sh"
