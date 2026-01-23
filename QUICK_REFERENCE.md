# 🚀 QUICK REFERENCE CARD

## Phase 1 Implementation - Critical Fixes

### ✅ What Was Implemented

| Fix | Status | Impact |
|-----|--------|--------|
| Auto-Reconnection | ✅ Done | App không crash khi Kafka down |
| Dead Letter Queue | ✅ Done | Zero data loss |
| Manual Offset Commit | ✅ Done | No duplicates, no data loss |
| Graceful Shutdown | ✅ Done | Safe deploys |

---

## 📝 Quick Commands

### Start Application
```bash
npm run start:dev          # Development
npm run start:prod         # Production
```

### Testing
```bash
./scripts/test-resilience.sh    # Resilience tests
./scripts/load-test.sh          # Load tests
```

### Monitoring
```bash
# Check stats
curl http://localhost:3000/api/v1/events/stats

# Check DLQ folder
ls -lh dlq/

# Monitor logs
tail -f logs/*.log | grep -E "ERROR|WARN|commit|DLQ"
```

### Troubleshooting
```bash
# Check Kafka connection
echo $KAFKA_BROKER

# Test ClickHouse
curl http://172.16.12.146:8124/ping

# View DLQ events
cat dlq/dlq-$(ls -t dlq/ | head -1)
```

---

## 🔧 Configuration (.env)

```bash
# Kafka Resilience
KAFKA_MAX_RETRIES=5                    # Reconnection attempts
KAFKA_REQUEST_TIMEOUT=30000            # 30s timeout
KAFKA_CONNECTION_TIMEOUT=10000         # 10s timeout
KAFKA_ALLOW_AUTO_TOPIC_CREATION=false  # Production safety

# Dead Letter Queue
KAFKA_DLQ_ENABLED=true                 # Enable DLQ
KAFKA_MAX_MESSAGE_RETRIES=3            # Before DLQ
```

---

## 📊 Expected Log Messages

### ✅ Normal Operations
```
✅ Kafka producer connected successfully
✅ Kafka consumer connected
✅ Successfully flushed 1000 events and committed 1000 offsets
```

### ⚠️ Kafka Disconnect
```
⚠️ Kafka producer disconnected. Attempting to reconnect...
⏳ Retrying in 2000ms...
✅ Kafka producer reconnected
```

### ❌ ClickHouse Failure
```
❌ Failed to flush buffer: Connection refused
⚠️ Saved 1000 events to DLQ file: dlq-1737610823000.json
```

### 🛑 Graceful Shutdown
```
⚠️ Received shutdown signal: SIGTERM
1. Pausing consumer...
3. Flushing remaining buffer...
✅ Graceful shutdown completed
```

---

## 🆘 Common Issues

### Issue: App won't start
```bash
# Check Kafka brokers
ping 172.16.12.105

# Verify .env config
cat .env | grep KAFKA_BROKER
```

### Issue: DLQ files growing
```bash
# Check ClickHouse
curl http://172.16.12.146:8124/ping

# View recent DLQ files
ls -lht dlq/ | head -5
```

### Issue: High memory usage
```bash
# Check buffer size
curl http://localhost:3000/api/v1/events/stats

# Adjust in .env if needed
EVENT_BUFFER_SIZE=500  # Reduce from 1000
```

---

## 📈 Key Metrics to Monitor

| Metric | Target | Alert If |
|--------|--------|----------|
| Consumer Lag | <1000 | >5000 |
| Buffer Size | <1000 | >BUFFER_SIZE |
| DLQ Files | 0 | >10 files/hour |
| Error Rate | <0.1% | >1% |
| Uptime | >99.9% | <99% |

---

## 🔄 Recovery Procedures

### Kafka Down
1. **Wait**: Auto-reconnect tries 5 times
2. **Check**: `docker ps | grep kafka`
3. **Restart**: `docker restart kafka-1`
4. **Verify**: Watch logs for "✅ reconnected"

### ClickHouse Down
1. Events go to DLQ automatically
2. Fix ClickHouse
3. Replay DLQ files (see PRODUCTION_REVIEW.md)

### DLQ Replay
```bash
# List DLQ files
ls -lh dlq/

# Manual replay (TODO: create script)
# For now: check PRODUCTION_REVIEW.md section on DLQ replay
```

---

## 🎯 Success Criteria

- ✅ App starts without Kafka crashes
- ✅ No data loss during deploys  
- ✅ DLQ captures failed events
- ✅ Manual offset commit works
- ✅ Graceful shutdown completes

---

## 📞 Team Contacts

- **On-call**: [Your team]
- **Slack**: #video-tracking
- **Runbooks**: See PRODUCTION_REVIEW.md

---

**Version**: 1.1.0-resilience  
**Last Updated**: 2026-01-23  
**Status**: ✅ Production Ready
