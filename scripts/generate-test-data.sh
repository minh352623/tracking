#!/bin/bash

# Generate 100 test events as JSON file
# Usage: ./scripts/generate-test-data.sh > test-events.json

TOTAL_EVENTS=100

# Arrays of test data
USERS=("user_001" "user_002" "user_003" "user_004" "user_005" "user_006" "user_007" "user_008" "user_009" "user_010")
VIDEOS=("video_tech_001" "video_music_002" "video_sports_003" "video_cooking_004" "video_travel_005" "video_gaming_006" "video_news_007" "video_education_008" "video_entertainment_009" "video_fitness_010")
EVENT_TYPES=("view_start" "view_end" "scroll_pass" "like" "comment" "share" "save" "pause" "resume" "seek")
DEVICE_TYPES=("web" "ios" "android")
NETWORK_TYPES=("wifi" "4g" "5g")
LOCATIONS=("Ho Chi Minh City" "Hanoi" "Da Nang" "Can Tho" "Hai Phong" "Nha Trang" "Hue" "Bien Hoa" "Vung Tau" "Buon Ma Thuot")

echo "{"
echo '  "events": ['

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
  
  # Generate unique IDs
  EVENT_ID=$(uuidgen)
  SESSION_ID="session_${USER_ID}_$(date +%s)_${i}"
  
  # Random timestamp within last 7 days
  DAYS_AGO=$((RANDOM % 7))
  HOURS_AGO=$((RANDOM % 24))
  TIMESTAMP=$(date -u -v-${DAYS_AGO}d -v-${HOURS_AGO}H +%Y-%m-%dT%H:%M:%S.000Z 2>/dev/null || date -u -d "$DAYS_AGO days ago $HOURS_AGO hours ago" +%Y-%m-%dT%H:%M:%S.000Z 2>/dev/null || date -u +%Y-%m-%dT%H:%M:%S.000Z)
  
  cat << EOF
    {
      "event_id": "$EVENT_ID",
      "user_id": "$USER_ID",
      "video_id": "$VIDEO_ID",
      "session_id": "$SESSION_ID",
      "event_type": "$EVENT_TYPE",
      "position_index": $POSITION_INDEX,
      "impression_timestamp": "$TIMESTAMP",
      "scroll_speed_ms": $SCROLL_SPEED,
      "device_type": "$DEVICE_TYPE",
      "network_type": "$NETWORK_TYPE",
      "geo_location": "$LOCATION",
      "time_of_day": $TIME_OF_DAY,
      "day_of_week": $DAY_OF_WEEK
    }
EOF
  
  # Add comma except for last item
  if [ $i -lt $TOTAL_EVENTS ]; then
    echo ","
  else
    echo ""
  fi
done

echo "  ]"
echo "}"
