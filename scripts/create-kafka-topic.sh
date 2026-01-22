#!/bin/bash

# Script to create Kafka topics with configured partition count
# Usage: ./scripts/create-kafka-topic.sh

# Load environment variables
if [ -f .env ]; then
  export $(cat .env | grep -v '^#' | xargs)
fi

KAFKA_BROKER=${KAFKA_BROKER:-localhost:9092}
TOPIC_NAME=${KAFKA_TOPIC_VIDEO_EVENTS:-video-events}
PARTITIONS=${KAFKA_PARTITIONS:-10}
REPLICATION_FACTOR=${KAFKA_REPLICATION_FACTOR:-1}

echo "🚀 Creating Kafka topic with configuration:"
echo "   Broker: $KAFKA_BROKER"
echo "   Topic: $TOPIC_NAME"
echo "   Partitions: $PARTITIONS"
echo "   Replication Factor: $REPLICATION_FACTOR"
echo ""

# Check if running inside Docker
if command -v docker &> /dev/null; then
  echo "📦 Creating topic using Docker..."
  docker exec -it kafka kafka-topics.sh \
    --create \
    --if-not-exists \
    --bootstrap-server $KAFKA_BROKER \
    --topic $TOPIC_NAME \
    --partitions $PARTITIONS \
    --replication-factor $REPLICATION_FACTOR \
    --config retention.ms=604800000 \
    --config segment.ms=86400000
    
  echo ""
  echo "✅ Topic created successfully!"
  echo ""
  echo "📊 Topic details:"
  docker exec -it kafka kafka-topics.sh \
    --describe \
    --bootstrap-server $KAFKA_BROKER \
    --topic $TOPIC_NAME
else
  echo "⚠️  Docker not found. Please ensure Kafka is running."
  echo "You can create the topic manually with:"
  echo ""
  echo "kafka-topics.sh --create --if-not-exists \\"
  echo "  --bootstrap-server $KAFKA_BROKER \\"
  echo "  --topic $TOPIC_NAME \\"
  echo "  --partitions $PARTITIONS \\"
  echo "  --replication-factor $REPLICATION_FACTOR"
fi
