.PHONY: help init-db start-kafka stop-kafka clean-kafka start-app test-api

# Default target
help:
	@echo "📖 Video Event Tracking System - Available Commands"
	@echo ""
	@echo "🔧 Setup Commands:"
	@echo "  make init-db        - Initialize ClickHouse database"
	@echo "  make start-kafka    - Start Kafka with Docker Compose"
	@echo "  make stop-kafka     - Stop Kafka containers"
	@echo "  make clean-kafka    - Remove Kafka containers and volumes"
	@echo ""
	@echo "🚀 Application Commands:"
	@echo "  make install        - Install npm dependencies"
	@echo "  make start-app      - Start NestJS application (dev mode)"
	@echo "  make build          - Build NestJS application"
	@echo ""
	@echo "✅ Complete Setup:"
	@echo "  make setup          - Run complete setup (Kafka + DB + Install)"
	@echo ""
	@echo "🧪 Testing Commands:"
	@echo "  make test-api       - Test API with sample event"
	@echo "  make check-events   - Check events in ClickHouse"
	@echo "  make check-sessions - Check sessions in ClickHouse"
	@echo ""
	@echo "📊 Monitoring:"
	@echo "  make kafka-ui       - Open Kafka UI in browser"
	@echo "  make swagger        - Open Swagger docs in browser"
	@echo "  make logs-kafka     - View Kafka logs"
	@echo ""
	@echo "🔄 DLQ Management:"
	@echo "  make dlq-list       - List all DLQ files (via API)"
	@echo "  make dlq-stats      - Show DLQ statistics"
	@echo "  make dlq-retry-all  - Retry all pending DLQ files"
	@echo "  make dlq-purge      - Purge archived DLQ files"
	@echo "  make dlq-local      - List DLQ files locally (no API)"
	@echo ""

# Initialize ClickHouse database
init-db:
	@echo "🔧 Initializing ClickHouse database..."
	@./scripts/init-clickhouse.sh

# Start Kafka
start-kafka:
	@echo "🚀 Starting Kafka..."
	@docker-compose -f docker-compose.kafka.yml up -d
	@echo "⏳ Waiting for Kafka to be ready..."
	@sleep 5
	@docker-compose -f docker-compose.kafka.yml ps

# Stop Kafka
stop-kafka:
	@echo "🛑 Stopping Kafka..."
	@docker-compose -f docker-compose.kafka.yml down

# Clean Kafka (remove volumes)
clean-kafka:
	@echo "🧹 Cleaning Kafka..."
	@docker-compose -f docker-compose.kafka.yml down -v

# Install dependencies
install:
	@echo "📦 Installing dependencies..."
	@npm install

# Start application (dev mode)
start-app:
	@echo "🚀 Starting NestJS application..."
	@npm run start:dev

# Build application
build:
	@echo "🏗️  Building application..."
	@npm run build

# Complete setup
setup: start-kafka init-db install
	@echo ""
	@echo "✅ Setup complete!"
	@echo ""
	@echo "Next steps:"
	@echo "  1. Run: make start-app"
	@echo "  2. Test: make test-api"
	@echo "  3. Open Swagger: http://localhost:3000/api"

# Test API with sample event
test-api:
	@echo "🧪 Testing API with sample event..."
	@curl -X POST http://localhost:3000/api/v1/events/track \
	  -H "Content-Type: application/json" \
	  -d '{ \
	    "event_id": "550e8400-e29b-41d4-a716-446655440000", \
	    "user_id": "test_user", \
	    "video_id": "test_video", \
	    "session_id": "test_session", \
	    "event_type": "view_start", \
	    "position_index": 0, \
	    "impression_timestamp": "'$$(date -u +%Y-%m-%dT%H:%M:%S.000Z)'", \
	    "device_type": "web", \
	    "network_type": "wifi", \
	    "geo_location": "Test Location", \
	    "time_of_day": '$$(date +%H)', \
	    "day_of_week": '$$(date +%u)' \
	  }'
	@echo ""

# Check events in ClickHouse
check-events:
	@echo "📊 Recent events in ClickHouse:"
	@clickhouse-client --host localhost --database observability --user default --password test \
	  --query "SELECT event_id, user_id, video_id, event_type, created_at FROM playback_events ORDER BY created_at DESC LIMIT 10"

# Check sessions in ClickHouse
check-sessions:
	@echo "📊 Recent sessions in ClickHouse:"
	@clickhouse-client --host localhost --database observability --user default --password test \
	  --query "SELECT session_id, user_id, video_id, total_watch_time_ms, is_valid_view FROM watch_sessions ORDER BY started_at DESC LIMIT 10"

# Open Kafka UI
kafka-ui:
	@echo "🌐 Opening Kafka UI..."
	@open http://localhost:8080

# Open Swagger
swagger:
	@echo "📚 Opening Swagger documentation..."
	@open http://localhost:3000/api

# View Kafka logs
logs-kafka:
	@docker-compose -f docker-compose.kafka.yml logs -f kafka

# ==================== DLQ Management ====================

# List DLQ files via API
dlq-list:
	@./scripts/dlq-manager.sh list

# Show DLQ statistics
dlq-stats:
	@./scripts/dlq-manager.sh stats

# Retry all DLQ files (reinsert to ClickHouse)
dlq-retry-all:
	@./scripts/dlq-manager.sh retry-all reinsert_clickhouse 100 10

# Purge archived DLQ files
dlq-purge:
	@./scripts/dlq-manager.sh purge

# List DLQ files locally (no API needed)
dlq-local:
	@./scripts/dlq-manager.sh local-list
