# ⚠️ ClickHouse Required

## Hiện trạng

ClickHouse chưa chạy tại `localhost:8123`. Bạn cần start ClickHouse trước khi chạy application.

## Cách start ClickHouse

### Cách 1: Nếu đã cài ClickHouse (Homebrew - macOS)

```bash
# Start ClickHouse service
brew services start clickhouse

# Verify
curl http://localhost:8123/ping
# Expected: Ok.
```

### Cách 2: Nếu đã cài ClickHouse (Linux)

```bash
# Start service
sudo service clickhouse-server start

# Verify
curl http://localhost:8123/ping
```

### Cách 3: Sử dụng Docker (Nếu chưa cài)

Thêm ClickHouse vào `docker-compose.kafka.yml`:

```bash
# Stop services hiện tại
docker-compose -f docker-compose.kafka.yml down

# Tạo file docker-compose mới với ClickHouse
cat >> docker-compose.kafka.yml << 'EOF'

  clickhouse:
    image: clickhouse/clickhouse-server:latest
    container_name: clickhouse
    ports:
      - "8123:8123"
      - "9000:9000"
    environment:
      CLICKHOUSE_DB: observability
      CLICKHOUSE_USER: default
      CLICKHOUSE_PASSWORD: test
    volumes:
      - clickhouse-data:/var/lib/clickhouse
    networks:
      - tracking-network

volumes:
  clickhouse-data:
    driver: local
EOF

# Start lại
docker-compose -f docker-compose.kafka.yml up -d
```

### Cách 4: Cài mới ClickHouse (macOS)

```bash
# Install via Homebrew
brew install clickhouse

# Start service
brew services start clickhouse

# Wait a few seconds for startup
sleep 5

# Verify
curl http://localhost:8123/ping
```

### Cách 5: Cài mới ClickHouse (Linux)

```bash
# Ubuntu/Debian
sudo apt-get install -y apt-transport-https ca-certificates dirmngr
GNUPGHOME=$(mktemp -d)
sudo GNUPGHOME="$GNUPGHOME" gpg --no-default-keyring --keyring /usr/share/keyrings/clickhouse-keyring.gpg --keyserver hkp://keyserver.ubuntu.com:80 --recv-keys 8919F6BD2B48D754
rm -rf "$GNUPGHOME"
chmod +r /usr/share/keyrings/clickhouse-keyring.gpg

echo "deb [signed-by=/usr/share/keyrings/clickhouse-keyring.gpg] https://packages.clickhouse.com/deb stable main" | sudo tee /etc/apt/sources.list.d/clickhouse.list
sudo apt-get update

sudo apt-get install -y clickhouse-server clickhouse-client

sudo service clickhouse-server start
```

## Verification

Sau khi start ClickHouse, verify kết nối:

```bash
# Test ping
curl http://localhost:8123/ping

# Expected output: Ok.

# Test query
curl "http://localhost:8123/?query=SELECT+1"

# Expected output: 1
```

## Initialize Database

Sau khi ClickHouse đã chạy:

```bash
# Initialize tables
./scripts/init-clickhouse-http.sh

# Or use Makefile
make init-db
```

Expected output:
```
🔧 Initializing ClickHouse Database...
✓ ClickHouse connection successful
📝 Creating playback_events table...
✓ playback_events table created
📝 Creating watch_sessions table...
✓ watch_sessions table created
📊 Verifying tables...
Tables in database 'observability':
playback_events
watch_sessions
🎉 ClickHouse database initialization complete!
```

## Verify Tables Created

```bash
curl "http://localhost:8123/?database=observability&query=SHOW+TABLES"
```

Expected:
```
playback_events
watch_sessions
```

## Then Start Application

Sau khi ClickHouse đã sẵn sàng:

```bash
npm run start:dev
```

Application sẽ kết nối thành công và không còn lỗi "ClickHouse insert failed".

---

**TL;DR for macOS users:**
```bash
# Install (if not installed)
brew install clickhouse

# Start
brew services start clickhouse

# Initialize DB
./scripts/init-clickhouse-http.sh

# Start app
npm run start:dev
```

**TL;DR for Docker users:**
See "Cách 3" above to add ClickHouse to docker-compose.
