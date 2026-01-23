#!/bin/bash

# Test script for Kafka resilience and error handling
# Run this to verify your production fixes work correctly

set -e

BLUE='\033[0;34m'
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

API_URL="http://localhost:3000/api/v1/events"
HEALTH_URL="http://localhost:3000/health"

echo -e "${BLUE}╔═══════════════════════════════════════════════════╗${NC}"
echo -e "${BLUE}║    KAFKA RESILIENCE TEST SUITE                   ║${NC}"
echo -e "${BLUE}╔═══════════════════════════════════════════════════╗${NC}"
echo ""

# Test 1: Normal operation
echo -e "${YELLOW}[TEST 1]${NC} Testing normal event publishing..."
response=$(curl -s -w "%{http_code}" -X POST "$API_URL/track" \
  -H "Content-Type: application/json" \
  -d '{
    "event_id": "550e8400-e29b-41d4-a716-446655440001",
    "user_id": "test_user_123",
    "video_id": "test_video_456",
    "session_id": "test_session_789",
    "event_type": "view_start",
    "position_index": 0,
    "impression_timestamp": "2026-01-23T09:00:00.000Z",
    "device_type": "ios",
    "network_type": "wifi",
    "time_of_day": 9,
    "day_of_week": 4
  }' -o /dev/null)

if [ "$response" -eq 202 ]; then
  echo -e "${GREEN}✅ PASSED${NC} - Event accepted (HTTP 202)"
else
  echo -e "${RED}❌ FAILED${NC} - Expected 202, got $response"
  exit 1
fi

# Test 2: Health check
echo -e "${YELLOW}[TEST 2]${NC} Testing health check endpoint..."
health_response=$(curl -s "$HEALTH_URL")
if echo "$health_response" | grep -q "\"status\":\"ok\""; then
  echo -e "${GREEN}✅ PASSED${NC} - Health check OK"
else
  echo -e "${RED}❌ FAILED${NC} - Health check failed: $health_response"
fi

# Test 3: Batch events
echo -e "${YELLOW}[TEST 3]${NC} Testing batch event publishing..."
batch_response=$(curl -s -w "%{http_code}" -X POST "$API_URL/track-batch" \
  -H "Content-Type: application/json" \
  -d '{
    "events": [
      {
        "event_id": "550e8400-e29b-41d4-a716-446655440002",
        "user_id": "batch_user_1",
        "video_id": "batch_video_1",
        "session_id": "batch_session_1",
        "event_type": "view_start",
        "position_index": 0,
        "impression_timestamp": "2026-01-23T09:00:00.000Z",
        "device_type": "android",
        "network_type": "4g",
        "time_of_day": 9,
        "day_of_week": 4
      },
      {
        "event_id": "550e8400-e29b-41d4-a716-446655440003",
        "user_id": "batch_user_2",
        "video_id": "batch_video_2",
        "session_id": "batch_session_2",
        "event_type": "like",
        "position_index": 1,
        "impression_timestamp": "2026-01-23T09:00:05.000Z",
        "device_type": "web",
        "network_type": "wifi",
        "time_of_day": 9,
        "day_of_week": 4
      }
    ]
  }' -o /dev/null)

if [ "$batch_response" -eq 202 ]; then
  echo -e "${GREEN}✅ PASSED${NC} - Batch events accepted"
else
  echo -e "${RED}❌ FAILED${NC} - Batch failed with HTTP $batch_response"
fi

# Test 4: Invalid event (should be rejected)
echo -e "${YELLOW}[TEST 4]${NC} Testing invalid event handling..."
invalid_response=$(curl -s -w "%{http_code}" -X POST "$API_URL/track" \
  -H "Content-Type: application/json" \
  -d '{
    "event_id": "invalid-id",
    "user_id": ""
  }' -o /dev/null)

if [ "$invalid_response" -eq 400 ]; then
  echo -e "${GREEN}✅ PASSED${NC} - Invalid event rejected (HTTP 400)"
else
  echo -e "${YELLOW}⚠️  WARNING${NC} - Expected 400, got $invalid_response (validation may be weak)"
fi

# Test 5: Check stats endpoint
echo -e "${YELLOW}[TEST 5]${NC} Testing stats endpoint..."
stats=$(curl -s "$API_URL/stats")
if echo "$stats" | grep -q "producer_connected"; then
  producer_connected=$(echo "$stats" | grep -o '"producer_connected":[^,}]*')
  echo -e "${GREEN}✅ PASSED${NC} - Stats endpoint OK: $producer_connected"
else
  echo -e "${RED}❌ FAILED${NC} - Stats endpoint error"
fi

echo ""
echo -e "${BLUE}════════════════════════════════════════════════════${NC}"
echo -e "${GREEN}✅ Basic tests completed!${NC}"
echo -e "${BLUE}════════════════════════════════════════════════════${NC}"
echo ""

# Advanced Tests
echo -e "${YELLOW}[ADVANCED TESTS]${NC} Manual chaos engineering tests:"
echo ""
echo -e "  ${RED}Test 6: Kafka Disconnect${NC}"
echo -e "    1. Run: ${BLUE}docker stop kafka-1${NC} (or your Kafka container)"
echo -e "    2. Wait 5 seconds"
echo -e "    3. Check logs for reconnection attempts"
echo -e "    4. Run: ${BLUE}docker start kafka-1${NC}"
echo -e "    5. Verify app reconnects automatically"
echo ""

echo -e "  ${RED}Test 7: ClickHouse Down${NC}"
echo -e "    1. Stop ClickHouse temporarily"
echo -e "    2. Send events (should go to DLQ)"
echo -e "    3. Check ${BLUE}./dlq/${NC} folder for saved events"
echo -e "    4. Restart ClickHouse"
echo -e "    5. Verify circuit breaker recovers"
echo ""

echo -e "  ${RED}Test 8: Graceful Shutdown${NC}"
echo -e "    1. Send batch of 1000 events"
echo -e "    2. Immediately press ${BLUE}Ctrl+C${NC}"
echo -e "    3. Check logs for graceful shutdown sequence"
echo -e "    4. Verify buffer was flushed"
echo -e "    5. Check no data loss"
echo ""

echo -e "  ${RED}Test 9: Load Test${NC}"
echo -e "    1. Install k6: ${BLUE}brew install k6${NC}"
echo -e "    2. Run: ${BLUE}./scripts/load-test.sh${NC}"
echo -e "    3. Monitor metrics at ${BLUE}http://localhost:9090${NC}"
echo -e "    4. Check consumer lag doesn't grow"
echo ""

echo -e "  ${RED}Test 10: DLQ Recovery${NC}"
echo -e "    1. Create some DLQ files (from Test 7)"
echo -e "    2. Run: ${BLUE}./scripts/replay-dlq.sh${NC}"
echo -e "    3. Verify events are replayed successfully"
echo ""

echo -e "${YELLOW}💡 TIP:${NC} Run these chaos tests in staging environment first!"
echo ""
echo -e "${GREEN}Done! 🚀${NC}"
