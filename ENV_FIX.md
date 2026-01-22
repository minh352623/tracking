# 🔧 Environment Configuration Fix

## Vấn đề gốc

`.env` file không được NestJS load đúng cách, dẫn đến ClickHouse config sai.

## ✅ Đã sửa

### 1. **AppModule Configuration**
Updated `src/app.module.ts`:
```typescript
ConfigModule.forRoot({
  isGlobal: true,
  envFilePath: ['.env'],
  expandVariables: true,
  cache: false, // Disable cache during development
})
```

### 2. **ClickHouse Debug Logging**
Added debug logs in `src/config/clickhouse.config.ts` để xem env values được load như thế nào.

### 3. **Environment Switching Script**
Created `scripts/switch-clickhouse.sh` để dễ dàng switch giữa local và remote.

## 🚀 Cách sử dụng

### Switch to Local ClickHouse
```bash
./scripts/switch-clickhouse.sh local
```

### Switch to Remote ClickHouse  
```bash
./scripts/switch-clickhouse.sh remote
```

### Hiện tại đang dùng
File `.env` hiện tại đã được set to **localhost** by default.

## 📝 Manual Configuration

Nếu muốn edit manual, mở file `.env`:

**For Local:**
```env
CLICKHOUSE_HOST=localhost
CLICKHOUSE_PORT=8123
CLICKHOUSE_DB=observability
CLICKHOUSE_USER=default
CLICKHOUSE_PASSWORD=test
```

**For Remote:**
```env
CLICKHOUSE_HOST=too8csscoc4wgckkwc44wso0.blocktrend.xyz
CLICKHOUSE_PORT=8123
CLICKHOUSE_DB=observability
CLICKHOUSE_USER=default
CLICKHOUSE_PASSWORD="GBvAJ,wg5w|Ky;Ll"
```

## 🔄 Restart Application

Sau khi thay đổi `.env`:

1. Stop app: `Ctrl+C`
2. Restart: `npm run start:dev`

Lần này bạn sẽ thấy debug logs:
```
🔍 ClickHouse Config Debug:
  CLICKHOUSE_HOST from env: localhost
  CLICKHOUSE_HOST resolved: localhost
  CLICKHOUSE_PORT resolved: 8123
  CLICKHOUSE_DB resolved: observability
```

## ✅ Verification

Check logs khi app start:
- ❌ Before: `ClickHouse client initialized for too8csscoc4wgckkwc44wso0.blocktrend.xyz:8123`
- ✅ After: `ClickHouse client initialized for localhost:8123/observability`

## 🎯 Current Setup

File `.env` hiện tại:
- ✅ ClickHouse: **localhost:8123** (local development)
- ✅ Kafka: **localhost:9092** (Docker)
- ✅ Cache disabled để development dễ hơn

## Next Steps

1. ✅ `.env` đã được cập nhật
2. ✅ ConfigModule đã được fix
3. ⚠️  **Restart app** để apply changes
4. ✅ Verify trong logs

Restart app ngay:
```bash
# Stop current app (Ctrl+C)
# Then start again
npm run start:dev
```
