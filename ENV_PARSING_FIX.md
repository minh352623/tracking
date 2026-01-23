# 🔧 ENV PARSING FIX

## Issue
```
TypeError: 'timeout' is not a number, received 'string'
```

## Root Cause
Environment variables từ `.env` file luôn là **string**, nhưng Kafka config expects **number**.

`ConfigService.get<number>()` chỉ là **TypeScript type hint**, không tự động parse string → number.

## Solution Applied ✅

### Changed All Numeric Configs to Use `parseInt()`

**Before** ❌:
```typescript
connectionTimeout: this.configService.get<number>('KAFKA_CONNECTION_TIMEOUT', 10000)
```

**After** ✅:
```typescript
connectionTimeout: parseInt(this.configService.get<string>('KAFKA_CONNECTION_TIMEOUT', '10000'))
```

### Files Fixed:
1. ✅ `events.producer.ts` - All timeout configs
2. ✅ `events.consumer.ts` - All numeric configs

### All Affected Configs:
- ✅ `KAFKA_MAX_RETRIES` → `parseInt()`
- ✅ `KAFKA_CONNECTION_TIMEOUT` → `parseInt()`
- ✅ `KAFKA_REQUEST_TIMEOUT` → `parseInt()`
- ✅ `EVENT_BUFFER_SIZE` → `parseInt()`
- ✅ `EVENT_FLUSH_INTERVAL_MS` → `parseInt()`
- ✅ `KAFKA_MAX_MESSAGE_RETRIES` → `parseInt()`
- ✅ `KAFKA_ALLOW_AUTO_TOPIC_CREATION` → `=== 'true'`
- ✅ `KAFKA_DLQ_ENABLED` → `=== 'true'`

## Build Status
✅ **Build successful**

## Next Step
```bash
npm run start:dev
```

App should start without type errors now! 🚀
