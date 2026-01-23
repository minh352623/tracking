#!/bin/bash

# Script to send 100 test events with diverse parameters
# Usage: ./scripts/send-test-events.sh

API_URL="https://kg8sg0sk4cosgw4s4s4kc0og.blocktrend.xyz/api/v1/events/track"
TOTAL_EVENTS=100

# Arrays of test data
USERS=("user_001" "user_002" "user_003" "user_004" "user_005" "user_006" "user_007" "user_008" "user_009" "user_010")
VIDEOS=("video_tech_001" "video_music_002" "video_sports_003" "video_cooking_004" "video_travel_005" "video_gaming_006" "video_news_007" "video_education_008" "video_entertainment_009" "video_fitness_010")
EVENT_TYPES=("view_start" "view_end" "scroll_pass" "like" "comment" "share" "save" "follow_creator" "report")
DEVICE_TYPES=("web" "ios" "android")
NETWORK_TYPES=("wifi" "4g" "5g")
LOCATIONS=("Ho Chi Minh City" "Hanoi" "Da Nang" "Can Tho" "Hai Phong" "Nha Trang" "Hue" "Bien Hoa" "Vung Tau" "Buon Ma Thuot")

echo "🚀 Starting to send $TOTAL_EVENTS test events..."
echo ""

SUCCESS_COUNT=0
FAIL_COUNT=0

for i in $(seq 1 $TOTAL_EVENTS); do
  # Random selections
  USER_ID=${USERS[$((RANDOM % ${#USERS[@]}))]}
  VIDEO_ID=${VIDEOS[$((RANDOM % ${#VIDEOS[@]}))]}
  EVENT_TYPE=${EVENT_TYPES[$((RANDOM % ${#EVENT_TYPES[@]}))]}
  DEVICE_TYPE=${DEVICE_TYPES[$((RANDOM % ${#DEVICE_TYPES[@]}))]}
  NETWORK_TYPE=${NETWORK_TYPES[$((RANDOM % ${#NETWORK_TYPES[@]}))]}
  LOCATION=${LOCATIONS[$((RANDOM % ${#LOCATIONS[@]}))]}
  
  # Random values
  POSITION_INDEX=$((RANDOM % 20))
  TIME_OF_DAY=$((RANDOM % 24))
  DAY_OF_WEEK=$((RANDOM % 7 + 1))
  SCROLL_SPEED=$((RANDOM % 1000))
  
  # Generate IDs
  EVENT_ID=$(uuidgen)
  # Use a fixed session ID to generate many events within the same session
  SESSION_ID="session_test_003"
  
  # Random timestamp within last 10 minutes (to match aggregation query filter)
  MINUTES_AGO=$((RANDOM % 10))
  SECONDS_AGO=$((RANDOM % 60))
  # macOS date format
  TIMESTAMP=$(date -u -v-${MINUTES_AGO}M -v-${SECONDS_AGO}S +%Y-%m-%dT%H:%M:%S.000Z 2>/dev/null || \
              date -u -d "$MINUTES_AGO minutes ago $SECONDS_AGO seconds ago" +%Y-%m-%dT%H:%M:%S.000Z 2>/dev/null || \
              date -u +%Y-%m-%dT%H:%M:%S.000Z)
  
  # Send event
  RESPONSE=$(curl -s -X POST "$API_URL" \
    -H "Content-Type: application/json" \
    -d "{
      \"event_id\": \"$EVENT_ID\",
      \"user_id\": \"$USER_ID\",
      \"video_id\": \"$VIDEO_ID\",
      \"session_id\": \"$SESSION_ID\",
      \"event_type\": \"$EVENT_TYPE\",
      \"position_index\": $POSITION_INDEX,
      \"impression_timestamp\": \"$TIMESTAMP\",
      \"scroll_speed_ms\": $SCROLL_SPEED,
      \"device_type\": \"$DEVICE_TYPE\",
      \"network_type\": \"$NETWORK_TYPE\",
      \"geo_location\": \"$LOCATION\",
      \"time_of_day\": $TIME_OF_DAY,
      \"day_of_week\": $DAY_OF_WEEK
    }")
  
  # Check response
  if echo "$RESPONSE" | grep -q "success"; then
    SUCCESS_COUNT=$((SUCCESS_COUNT + 1))
    echo "✅ Event $i/$TOTAL_EVENTS: $EVENT_TYPE by $USER_ID on $VIDEO_ID"
  else
    FAIL_COUNT=$((FAIL_COUNT + 1))
    echo "❌ Event $i/$TOTAL_EVENTS: FAILED"
    echo "   Response: $RESPONSE"
  fi
  
  # Small delay to avoid overwhelming the server
  sleep 0.1
done

echo ""
echo "========================================="
echo "📊 Test Results:"
echo "   Total events sent: $TOTAL_EVENTS"
echo "   ✅ Successful: $SUCCESS_COUNT"
echo "   ❌ Failed: $FAIL_COUNT"
echo "========================================="
echo ""
echo "🔍 Verify data in ClickHouse:"
echo "   curl -s -u 'default:GBvAJ,wg5w|Ky;Ll' \\"
echo "     'http://172.16.12.146:8124/?database=observability&query=SELECT+count(*)+FROM+playback_events'"
echo ""
echo "📊 View sample data:"
echo "   curl -s -u 'default:GBvAJ,wg5w|Ky;Ll' \\"
echo "     'http://172.16.12.146:8124/?database=observability&query=SELECT+*+FROM+playback_events+LIMIT+10+FORMAT+Pretty'"
