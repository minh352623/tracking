# 🌐 Remote ClickHouse Setup

## Current Configuration

Your ClickHouse is hosted remotely at:
- **Host**: `too8csscoc4wgckkwc44wso0.blocktrend.xyz`
- **Port**: `9012` (maps to internal 8123)
- **Protocol**: `https`
- **Database**: `observability`

## ✅ Configuration Applied

File `.env` đã được cập nhật:

```env
CLICKHOUSE_HOST=too8csscoc4wgckkwc44wso0.blocktrend.xyz
CLICKHOUSE_PORT=9012
CLICKHOUSE_DB=observability
CLICKHOUSE_USER=default
CLICKHOUSE_PASSWORD=GBvAJ,wg5w|Ky;Ll
CLICKHOUSE_PROTOCOL=https
```

## 🔧 Code Changes

### 1. ClickHouse Service (`src/config/clickhouse.config.ts`)
- ✅ Added `CLICKHOUSE_PROTOCOL` support
- ✅ Constructs URL as `${protocol}://${host}:${port}`
- ✅ Works with both HTTP (local) and HTTPS (remote)

### 2. Environment Loading (`src/app.module.ts`)
- ✅ Disabled cache for development
- ✅ Added `expandVariables` for proper env parsing

## 🚀 Next Steps

### Step 1: Restart Application

```bash
# Stop current app (Ctrl+C in terminal)
npm run start:dev
```

### Step 2: Verify Connection

Khi app start, bạn sẽ thấy logs:

```
🔍 ClickHouse Config Debug:
  CLICKHOUSE_HOST from env: too8csscoc4wgckkwc44wso0.blocktrend.xyz
  CLICKHOUSE_HOST resolved: too8csscoc4wgckkwc44wso0.blocktrend.xyz
  CLICKHOUSE_PORT resolved: 9012
  CLICKHOUSE_DB resolved: observability
  CLICKHOUSE_PROTOCOL resolved: https
[Nest] LOG [ClickHouseService] ClickHouse client initialized for https://too8csscoc4wgckkwc44wso0.blocktrend.xyz:9012/observability
[Nest] LOG [ClickHouseService] ClickHouse connection successful
```

### Step 3: Initialize Database (If Needed)

#### Option A: Manual SQL via curl

```bash
# Test connection
curl -u "default:GBvAJ,wg5w|Ky;Ll" \
  "https://too8csscoc4wgckkwc44wso0.blocktrend.xyz:9012/?query=SELECT+1"

# Show tables
curl -u "default:GBvAJ,wg5w|Ky;Ll" \
  "https://too8csscoc4wgckkwc44wso0.blocktrend.xyz:9012/?database=observability&query=SHOW+TABLES"
```

#### Option B: Use ClickHouse Client (if installed)

```bash
clickhouse-client \
  --host too8csscoc4wgckkwc44wso0.blocktrend.xyz \
  --port 9012 \
  --user default \
  --password 'GBvAJ,wg5w|Ky;Ll' \
  --database observability \
  --secure \
  --query "SHOW TABLES"
```

#### Option C: Execute SQL File

```bash
# If tables don't exist, create them
cat database/clickhouse/init.sql | while IFS= read -r line; do
  curl -s -u "default:GBvAJ,wg5w|Ky;Ll" \
    "https://too8csscoc4wgckkwc44wso0.blocktrend.xyz:9012/?database=observability" \
    --data-binary "$line"
done
```

## 🔒 Security Notes

1. **Password in .env**: Password chứa special characters, đã được handle đúng
2. **HTTPS**: Remote connection sử dụng HTTPS để bảo mật
3. **Don't commit .env**: File `.env` đã có trong `.gitignore`

## 🔄 Switching Between Local and Remote

### Use Remote (Current)
```bash
# Already configured in .env
npm run start:dev
```

### Switch to Local
```bash
# Edit .env or use script
./scripts/switch-clickhouse.sh local

# Then restart
npm run start:dev
```

## 📊 Verify Tables Exist

### Via Application

Once app is running, test API:
```bash
curl http://localhost:3000/api/v1/events/stats
```

### Via Direct Query

```bash
curl -u "default:GBvAJ,wg5w|Ky;Ll" \
  "https://too8csscoc4wgckkwc44wso0.blocktrend.xyz:9012/?database=observability&query=SELECT+count(*)+FROM+playback_events"
```

## ⚠️ Troubleshooting

### Connection Timeout
If you get connection timeout:
- Check if VPN is required
- Verify firewall allows port 9012
- Check if server is accessible from your network

### Authentication Failed
- Verify password in `.env` is correct
- Check that user has permissions on database

### Tables Not Found
- Run init SQL manually (Option C above)
- Or verify tables exist with `SHOW TABLES` query

## ✅ Ready to Use

After restart, your application will:
1. ✅ Connect to remote ClickHouse via HTTPS
2. ✅ Use correct authentication
3. ✅ Read/Write events to `playback_events` table
4. ✅ Aggregate sessions to `watch_sessions` table

**Restart app now to test!** 🚀

```bash
npm run start:dev
```
