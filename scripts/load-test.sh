#!/bin/bash

# Load test script using Apache Bench (ab)
# Tests system under high load

set -e

BLUE='\033[0;34m'
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m'

API_URL="http://localhost:3000/api/v1/events/track"
BATCH_URL="http://localhost:3000/api/v1/events/track-batch"

echo -e "${BLUE}╔═══════════════════════════════════════════════════╗${NC}"
echo -e "${BLUE}║           KAFKA LOAD TEST SUITE                   ║${NC}"
echo -e "${BLUE}╚═══════════════════════════════════════════════════╝${NC}"
echo ""

# Check if ab is installed
if ! command -v ab &> /dev/null; then
    echo -e "${RED}❌ Apache Bench (ab) not found!${NC}"
    echo -e "${YELLOW}Install with: brew install httpd${NC}"
    exit 1
fi

# Create test data
EVENT_DATA='{
  "event_id": "550e8400-e29b-41d4-a716-446655440000",
  "user_id": "load_test_user",
  "video_id": "load_test_video",
  "session_id": "load_test_session",
  "event_type": "view_start",
  "position_index": 0,
  "impression_timestamp": "2026-01-23T09:00:00.000Z",
  "device_type": "ios",
  "network_type": "wifi",
  "time_of_day": 9,
  "day_of_week": 4
}'

echo "$EVENT_DATA" > /tmp/event-payload.json

echo -e "${YELLOW}[TEST 1]${NC} Light load: 100 requests, 10 concurrent"
ab -n 100 -c 10 -p /tmp/event-payload.json -T application/json "$API_URL" 2>&1 | grep -E "Requests per second|Time per request|Failed requests"
echo ""

echo -e "${YELLOW}[TEST 2]${NC} Medium load: 1,000 requests, 50 concurrent"
ab -n 1000 -c 50 -p /tmp/event-payload.json -T application/json "$API_URL" 2>&1 | grep -E "Requests per second|Time per request|Failed requests"
echo ""

echo -e "${YELLOW}[TEST 3]${NC} Heavy load: 10,000 requests, 100 concurrent"
ab -n 10000 -c 100 -p /tmp/event-payload.json -T application/json "$API_URL" 2>&1 | grep -E "Requests per second|Time per request|Failed requests"
echo ""

# Batch test
BATCH_DATA='{
  "events": [
    {
      "event_id": "550e8400-e29b-41d4-a716-446655440001",
      "user_id": "batch_user_1",
      "video_id": "batch_video_1",
      "session_id": "batch_session",
      "event_type": "view_start",
      "position_index": 0,
      "impression_timestamp": "2026-01-23T09:00:00.000Z",
      "device_type": "android",
      "network_type": "4g",
      "time_of_day": 9,
      "day_of_week": 4
    },
    {
      "event_id": "550e8400-e29b-41d4-a716-446655440002",
      "user_id": "batch_user_2",
      "video_id": "batch_video_2",
      "session_id": "batch_session",
      "event_type": "like",
      "position_index": 1,
      "impression_timestamp": "2026-01-23T09:00:05.000Z",
      "device_type": "web",
      "network_type": "wifi",
      "time_of_day": 9,
      "day_of_week": 4
    }
  ]
}'

echo "$BATCH_DATA" > /tmp/batch-payload.json

echo -e "${YELLOW}[TEST 4]${NC} Batch load: 1,000 batch requests, 20 concurrent (2,000 total events)"
ab -n 1000 -c 20 -p /tmp/batch-payload.json -T application/json "$BATCH_URL" 2>&1 | grep -E "Requests per second|Time per request|Failed requests"
echo ""

# Cleanup
rm -f /tmp/event-payload.json /tmp/batch-payload.json

echo -e "${GREEN}✅ Load test completed!${NC}"
echo ""
echo -e "${YELLOW}📊 Next steps:${NC}"
echo "  1. Check consumer lag: curl http://localhost:3000/api/v1/events/stats"
echo "  2. Check ClickHouse ingestion rate"
echo "  3. Monitor memory usage: docker stats"
echo "  4. Check DLQ folder: ls -lh dlq/"
echo ""
echo -e "${YELLOW}💡 Expected performance:${NC}"
echo "  - Requests/sec: >500 rps for single events"
echo "  - Failed requests: 0 (or <0.1%)"
echo "  - Avg latency: <50ms"
echo "  - Max latency: <500ms"
echo ""
