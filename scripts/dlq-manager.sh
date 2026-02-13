#!/bin/bash
# ============================================================
# DLQ Management Script
# Script to manage Dead Letter Queue files: list, retry, delete
# ============================================================

set -euo pipefail

# Configuration
BASE_URL="${DLQ_API_URL:-http://localhost:3000}"
AUTH_USER="${BASIC_AUTH_USERNAME:-admin}"
AUTH_PASS="${BASIC_AUTH_PASSWORD:-}"
API_PATH="/api/v1/dlq"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color
BOLD='\033[1m'

# ==================== Utility Functions ====================

log_info() {
  echo -e "${BLUE}ℹ️  $1${NC}"
}

log_success() {
  echo -e "${GREEN}✅ $1${NC}"
}

log_warning() {
  echo -e "${YELLOW}⚠️  $1${NC}"
}

log_error() {
  echo -e "${RED}❌ $1${NC}"
}

log_header() {
  echo ""
  echo -e "${BOLD}${CYAN}═══════════════════════════════════════════${NC}"
  echo -e "${BOLD}${CYAN}  $1${NC}"
  echo -e "${BOLD}${CYAN}═══════════════════════════════════════════${NC}"
  echo ""
}

# Check if jq is available
check_dependencies() {
  if ! command -v jq &> /dev/null; then
    log_warning "jq is not installed. Output will be raw JSON."
    log_info "Install jq: brew install jq (macOS) or apt install jq (Linux)"
    JQ_AVAILABLE=false
  else
    JQ_AVAILABLE=true
  fi

  if ! command -v curl &> /dev/null; then
    log_error "curl is required but not installed."
    exit 1
  fi
}

# Format JSON output
format_json() {
  if [ "$JQ_AVAILABLE" = true ]; then
    echo "$1" | jq '.'
  else
    echo "$1"
  fi
}

# Make API call with Basic Auth
api_call() {
  local method="$1"
  local endpoint="$2"
  local data="${3:-}"

  local url="${BASE_URL}${API_PATH}${endpoint}"
  local auth_header=""

  if [ -n "$AUTH_PASS" ]; then
    auth_header="-u ${AUTH_USER}:${AUTH_PASS}"
  fi

  local response
  if [ -n "$data" ]; then
    response=$(curl -s -X "$method" "$url" \
      $auth_header \
      -H "Content-Type: application/json" \
      -d "$data" \
      -w "\n%{http_code}" 2>/dev/null)
  else
    response=$(curl -s -X "$method" "$url" \
      $auth_header \
      -H "Content-Type: application/json" \
      -w "\n%{http_code}" 2>/dev/null)
  fi

  # Extract HTTP status code and body
  local http_code=$(echo "$response" | tail -n1)
  local body=$(echo "$response" | sed '$d')

  if [ "$http_code" -ge 400 ]; then
    log_error "API returned HTTP $http_code"
    format_json "$body"
    return 1
  fi

  echo "$body"
}

# ==================== Commands ====================

# List all DLQ files
cmd_list() {
  log_header "DLQ Files List"

  local response
  response=$(api_call GET "") || return 1

  if [ "$JQ_AVAILABLE" = true ]; then
    # Display stats
    echo -e "${BOLD}📊 Statistics:${NC}"
    echo "$response" | jq -r '.stats | "  Total Files:  \(.totalFiles)\n  Total Events: \(.totalEvents)\n  Total Size:   \(.totalSizeHuman)\n  Oldest File:  \(.oldestFile)\n  Newest File:  \(.newestFile)"'
    echo ""

    # Display file list as table
    local file_count=$(echo "$response" | jq '.files | length')
    if [ "$file_count" -eq 0 ]; then
      log_success "No DLQ files found. All clear! 🎉"
    else
      echo -e "${BOLD}📄 Files:${NC}"
      printf "  %-35s %-10s %-8s %-12s %s\n" "FILENAME" "SIZE" "EVENTS" "STATUS" "CREATED"
      printf "  %-35s %-10s %-8s %-12s %s\n" "-----------------------------------" "----------" "--------" "------------" "-------------------"

      echo "$response" | jq -r '.files[] | "  \(.filename)|\(.sizeHuman)|\(.eventCount)|\(.status)|\(.createdAt)"' | while IFS='|' read -r name size events status created; do
        printf "  %-35s %-10s %-8s %-12s %s\n" "$name" "$size" "$events" "$status" "$created"
      done
    fi
  else
    format_json "$response"
  fi
}

# Get DLQ stats only
cmd_stats() {
  log_header "DLQ Statistics"

  local response
  response=$(api_call GET "/stats") || return 1
  format_json "$response"
}

# View DLQ file detail
cmd_detail() {
  local filename="$1"

  if [ -z "$filename" ]; then
    log_error "Filename is required. Usage: $0 detail <filename>"
    return 1
  fi

  log_header "DLQ File Detail: $filename"

  local response
  response=$(api_call GET "/$filename") || return 1

  if [ "$JQ_AVAILABLE" = true ]; then
    echo -e "${BOLD}📋 File Info:${NC}"
    echo "$response" | jq '.fileInfo'
    echo ""
    echo -e "${BOLD}📦 Events Preview (first 10):${NC}"
    echo "$response" | jq '.eventsPreview'
    echo ""
    local total=$(echo "$response" | jq '.totalEvents')
    echo -e "${BOLD}Total Events: ${total}${NC}"
  else
    format_json "$response"
  fi
}

# Retry a single DLQ file
cmd_retry() {
  local filename="$1"
  local strategy="${2:-reinsert_clickhouse}"
  local batch_size="${3:-100}"

  if [ -z "$filename" ]; then
    log_error "Filename is required. Usage: $0 retry <filename> [strategy] [batch_size]"
    echo "  Strategies: reinsert_clickhouse (default), republish_kafka"
    return 1
  fi

  log_header "Retry DLQ File: $filename"
  log_info "Strategy: $strategy"
  log_info "Batch Size: $batch_size"
  echo ""

  read -p "Are you sure you want to retry this file? (y/N) " confirm
  if [ "$confirm" != "y" ] && [ "$confirm" != "Y" ]; then
    log_warning "Retry cancelled."
    return 0
  fi

  local data="{\"filename\":\"$filename\",\"strategy\":\"$strategy\",\"batchSize\":$batch_size}"

  local response
  response=$(api_call POST "/retry" "$data") || return 1

  if [ "$JQ_AVAILABLE" = true ]; then
    local status=$(echo "$response" | jq -r '.status')
    local total=$(echo "$response" | jq '.totalEvents')
    local success=$(echo "$response" | jq '.successCount')
    local failed=$(echo "$response" | jq '.failedCount')
    local duration=$(echo "$response" | jq '.durationMs')

    echo ""
    if [ "$status" = "completed" ]; then
      log_success "Retry completed successfully!"
    elif [ "$status" = "partially_completed" ]; then
      log_warning "Retry partially completed."
    else
      log_error "Retry failed!"
    fi

    echo ""
    echo -e "  Status:   ${BOLD}$status${NC}"
    echo -e "  Total:    $total events"
    echo -e "  Success:  ${GREEN}$success${NC}"
    echo -e "  Failed:   ${RED}$failed${NC}"
    echo -e "  Duration: ${duration}ms"

    # Show errors if any
    local errors=$(echo "$response" | jq '.errors // []')
    if [ "$errors" != "null" ] && [ "$errors" != "[]" ]; then
      echo ""
      echo -e "${BOLD}Errors:${NC}"
      echo "$response" | jq -r '.errors[]' | while read -r err; do
        echo -e "  ${RED}• $err${NC}"
      done
    fi
  else
    format_json "$response"
  fi
}

# Retry all DLQ files
cmd_retry_all() {
  local strategy="${1:-reinsert_clickhouse}"
  local batch_size="${2:-100}"
  local max_files="${3:-10}"

  log_header "Retry All DLQ Files"
  log_info "Strategy: $strategy"
  log_info "Batch Size: $batch_size"
  log_info "Max Files: $max_files"
  echo ""

  read -p "Are you sure you want to retry ALL pending DLQ files? (y/N) " confirm
  if [ "$confirm" != "y" ] && [ "$confirm" != "Y" ]; then
    log_warning "Retry cancelled."
    return 0
  fi

  local data="{\"strategy\":\"$strategy\",\"batchSize\":$batch_size,\"maxFiles\":$max_files}"

  local response
  response=$(api_call POST "/retry-all" "$data") || return 1

  if [ "$JQ_AVAILABLE" = true ]; then
    echo ""
    echo -e "${BOLD}📊 Summary:${NC}"
    echo "$response" | jq -r '"  Files Processed:   \(.totalFilesProcessed)\n  Success Files:     \(.successFiles)\n  Failed Files:      \(.failedFiles)\n  Events Processed:  \(.totalEventsProcessed)\n  Events Success:    \(.totalEventsSuccess)\n  Events Failed:     \(.totalEventsFailed)\n  Total Duration:    \(.totalDurationMs)ms"'

    echo ""
    echo -e "${BOLD}📄 Results per file:${NC}"
    echo "$response" | jq -r '.results[] | "  [\(.status)] \(.filename): \(.successCount)/\(.totalEvents) events (\(.durationMs)ms)"'
  else
    format_json "$response"
  fi
}

# Delete specific DLQ files
cmd_delete() {
  local filenames=("$@")

  if [ ${#filenames[@]} -eq 0 ]; then
    log_error "At least one filename is required. Usage: $0 delete <file1> [file2] ..."
    return 1
  fi

  log_header "Delete DLQ Files"
  for f in "${filenames[@]}"; do
    echo "  • $f"
  done
  echo ""

  read -p "Are you sure you want to DELETE these files permanently? (y/N) " confirm
  if [ "$confirm" != "y" ] && [ "$confirm" != "Y" ]; then
    log_warning "Delete cancelled."
    return 0
  fi

  # Build JSON array
  local json_array=$(printf '%s\n' "${filenames[@]}" | jq -R . | jq -s .)
  local data="{\"filenames\":$json_array}"

  local response
  response=$(api_call DELETE "" "$data") || return 1

  if [ "$JQ_AVAILABLE" = true ]; then
    local deleted=$(echo "$response" | jq '.deletedCount')
    log_success "Deleted $deleted files"
    echo "$response" | jq '.'
  else
    format_json "$response"
  fi
}

# Purge archived DLQ files
cmd_purge() {
  log_header "Purge Archived DLQ Files"

  read -p "Are you sure you want to PURGE all archived DLQ files? (y/N) " confirm
  if [ "$confirm" != "y" ] && [ "$confirm" != "Y" ]; then
    log_warning "Purge cancelled."
    return 0
  fi

  local response
  response=$(api_call DELETE "/archived") || return 1

  if [ "$JQ_AVAILABLE" = true ]; then
    local deleted=$(echo "$response" | jq '.deletedCount')
    log_success "Purged $deleted archived files"
    echo "$response" | jq '.'
  else
    format_json "$response"
  fi
}

# Local file-only mode: list DLQ files directly (no API)
cmd_local_list() {
  local dlq_dir="${DLQ_DIR:-./dlq}"

  log_header "Local DLQ Files (no API)"

  if [ ! -d "$dlq_dir" ]; then
    log_warning "DLQ directory not found: $dlq_dir"
    return 1
  fi

  local file_count=$(find "$dlq_dir" -maxdepth 1 -name "dlq-*.json" 2>/dev/null | wc -l | tr -d ' ')

  if [ "$file_count" -eq 0 ]; then
    log_success "No DLQ files found. All clear! 🎉"
    return 0
  fi

  echo -e "${BOLD}Found $file_count DLQ files:${NC}"
  echo ""
  printf "  %-35s %-10s %-8s %s\n" "FILENAME" "SIZE" "EVENTS" "CREATED"
  printf "  %-35s %-10s %-8s %s\n" "-----------------------------------" "----------" "--------" "-------------------"

  for file in "$dlq_dir"/dlq-*.json; do
    local fname=$(basename "$file")
    local size=$(du -h "$file" | cut -f1 | tr -d ' ')

    # Count events
    local events=0
    if [ "$JQ_AVAILABLE" = true ]; then
      events=$(jq 'if type == "array" then length else 1 end' "$file" 2>/dev/null || echo "?")
    fi

    # Extract timestamp from filename
    local ts=$(echo "$fname" | sed 's/dlq-\([0-9]*\)\.json/\1/')
    local created=""
    if [[ "$OSTYPE" == "darwin"* ]]; then
      created=$(date -r $(( ts / 1000 )) "+%Y-%m-%d %H:%M:%S" 2>/dev/null || echo "?")
    else
      created=$(date -d "@$(( ts / 1000 ))" "+%Y-%m-%d %H:%M:%S" 2>/dev/null || echo "?")
    fi

    printf "  %-35s %-10s %-8s %s\n" "$fname" "$size" "$events" "$created"
  done

  echo ""
  local total_size=$(du -sh "$dlq_dir" 2>/dev/null | cut -f1 | tr -d ' ')
  echo -e "  ${BOLD}Total Size: $total_size${NC}"
}

# ==================== Usage ====================

usage() {
  echo -e "${BOLD}${CYAN}DLQ Management CLI${NC}"
  echo ""
  echo "Usage: $0 <command> [options]"
  echo ""
  echo -e "${BOLD}Commands:${NC}"
  echo "  list                              List all DLQ files (via API)"
  echo "  stats                             Show DLQ statistics (via API)"
  echo "  detail <filename>                 View DLQ file detail (via API)"
  echo "  retry <filename> [strategy] [bs]  Retry a single DLQ file"
  echo "  retry-all [strategy] [bs] [max]   Retry all pending DLQ files"
  echo "  delete <file1> [file2] ...        Delete specific DLQ files"
  echo "  purge                             Purge all archived DLQ files"
  echo "  local-list                        List DLQ files (no API, local only)"
  echo ""
  echo -e "${BOLD}Strategies:${NC}"
  echo "  reinsert_clickhouse   Reinsert events directly to ClickHouse (default)"
  echo "  republish_kafka       Republish events to Kafka topic for reprocessing"
  echo ""
  echo -e "${BOLD}Environment Variables:${NC}"
  echo "  DLQ_API_URL            API base URL (default: http://localhost:3000)"
  echo "  BASIC_AUTH_USERNAME    Basic Auth username (default: admin)"
  echo "  BASIC_AUTH_PASSWORD    Basic Auth password"
  echo "  DLQ_DIR                Local DLQ directory for local-list (default: ./dlq)"
  echo ""
  echo -e "${BOLD}Examples:${NC}"
  echo "  $0 list"
  echo "  $0 detail dlq-1737610823000.json"
  echo "  $0 retry dlq-1737610823000.json reinsert_clickhouse 200"
  echo "  $0 retry-all republish_kafka 100 5"
  echo "  $0 delete dlq-1737610823000.json dlq-1737610824000.json"
  echo "  $0 purge"
  echo "  $0 local-list"
}

# ==================== Main ====================

main() {
  check_dependencies

  local command="${1:-help}"
  shift 2>/dev/null || true

  case "$command" in
    list)       cmd_list ;;
    stats)      cmd_stats ;;
    detail)     cmd_detail "$@" ;;
    retry)      cmd_retry "$@" ;;
    retry-all)  cmd_retry_all "$@" ;;
    delete)     cmd_delete "$@" ;;
    purge)      cmd_purge ;;
    local-list) cmd_local_list ;;
    help|--help|-h)
      usage
      ;;
    *)
      log_error "Unknown command: $command"
      usage
      exit 1
      ;;
  esac
}

main "$@"
