# 📋 Tài liệu Tổng hợp: Audit & Kế hoạch Phát triển Hệ thống

Tài liệu này cung cấp cái nhìn toàn diện về thực trạng hệ thống **Video Event Tracking** và lộ trình nâng cấp dành cho đội ngũ phát triển.

---

## 🔍 I. Báo cáo Audit (Audit Report)

### 1. Tổng quan (Overview)

Hệ thống được xây dựng trên stack **NestJS, Kafka, ClickHouse và MongoDB**. Kiến trúc hiện tại phân tách tốt giữa tầng thu thập (Producer) và tầng xử lý/lưu trữ (Consumer + ClickHouse).

### 2. Đánh giá Chi tiết (Detailed Findings)

#### 📡 Tích hợp Kafka (`events.producer.ts`, `events.consumer.ts`)

- **Ưu điểm**:
  - Cơ chế `connectWithRetry` với exponential backoff ổn định.
  - Consumer hỗ trợ Batch Processing và Manual Commit Offset.
  - Có hệ thống DLQ (Dead Letter Queue) đa tầng (Kafka topic & file-based).
  - Hỗ trợ Graceful Shutdown bảo vệ dữ liệu.
- **Lưu ý**: Cần đảm bảo logic insert Clickhouse có thể xử lý trùng lặp dữ liệu (Idempotency) vì cơ chế commit offset là _at-least-once_.

#### 🗄️ Tích hợp ClickHouse (`init.sql`, `clickhouse.config.ts`)

- **Ưu điểm**: Schema tối ưu với Partitioning và Indexing (Bloom Filter, MinMax). Sử dụng Enum8 tiết kiệm dung lượng.
- **Lưu ý**: Bảng `watch_sessions` hiện tại dùng `MergeTree`. Nên chuyển sang `ReplacingMergeTree` để tự động xử lý trùng lặp khi aggregation chạy lại.

#### 🔄 Session Aggregation (`sessions.service.ts`)

- **Ưu điểm**: Cronjob chạy ổn định, logic tính toán metrics đầy đủ (`watch_time`, `engagement`).
- **Lưu ý**: Check `existingSessions` bằng `session_id` có thể chậm dần theo thời gian. Cần monitor hiệu năng query khi dữ liệu lớn.

### 3. Kết luận Audit

Hệ thống đạt chuẩn **Production-Ready** cho giai đoạn hiện tại. Cần tập trung tối ưu cơ chế **Deduplication** và mở rộng khả năng **Observability** (giám sát).

---

## ⚡ II. Brainstorm: Đề xuất Tính năng mới

Dưới đây là các tính năng đề xuất sắp xếp theo thứ tự ưu tiên:

### 🚀 Mức độ 1: Cần thiết ngay (Tối ưu hóa & Tin cậy)

| Tính năng                    | Mô tả                                    | Lợi ích                                |
| :--------------------------- | :--------------------------------------- | :------------------------------------- | ------- |
| **ClickHouse Deduplication** | Chuyển bảng sang `ReplacingMergeTree`.   | Đảm bảo tính nhất quán dữ liệu.        |
| **Health Check Endpoint**    | Thêm endpoint `/health`.                 | Giúp Load Balancer/K8s monitor status. | => done |
| **Advanced DLQ Management**  | Script/API để retry dữ liệu từ file DLQ. | Xử lý dữ liệu lỗi chủ động.            | => done |
| **Detailed Logging/Tracing** | Tích hợp OpenTelemetry/TraceID.          | Debug luồng event end-to-end.          | => done |

### 📈 Mức độ 2: Nâng cao (Analytics & BI)

| Tính năng                   | Mô tả                                   | Lợi ích                                  |
| :-------------------------- | :-------------------------------------- | :--------------------------------------- |
| **Real-time Dashboard API** | Endpoint lấy stats real-time.           | Hiển thị biểu đồ hoạt động ngay lập tức. |
| **User Funnel Analytics**   | Tracking luồng: View -> Like -> Follow. | Hiểu rõ hành vi chuyển đổi.              |
| **Heatmap Data Support**    | Lưu thêm chi tiết `seek_from/to`.       | Phân tích đoạn video hấp dẫn nhất.       |

### 🎨 Mức độ 3: Sáng tạo (Future Features)

- **AI Engagement Prediction**: Dự đoán khả năng user rời bỏ video.
- **A/B Testing Tracking**: Thêm fields đo lường hiệu quả các bản thử nghiệm.
- **Geo-Heatmap**: Phân tích hành vi theo vùng địa lý.

---

## 🛠️ III. Kế hoạch Triển khai (Implementation Plan)

### 🚀 Phase 2: Refactor Modules (Dành cho Team Member)

#### 1. Cập nhật Events Module

- **EventsController**: Loại bỏ việc tự định nghĩa status success thủ công (Sẽ dùng Interceptor ở Phase 1).
- **EventsService**: Sử dụng `BusinessException` thay vì `Error` thuần túy cho các lỗi logic nghiệp vụ.

#### 2. Cập nhật Average Watch Time Module

- Đảm bảo các hàm trả về dữ liệu nguyên bản (Plain objects), không nhúng thêm metadata thủ công vào kết quả.

### 🧪 Phase 3: Kiểm chứng (Verification)

1. **Automated Tests**: Chạy `npm test` và bổ sung test case cho `BusinessExceptionFilter`.
2. **Manual Test**: Verify format phản hồi qua Postman:
   - Thành công: `{ "success": true, "data": { ... } }`
   - Thất bại: `{ "success": false, "code": "ERR_CODE", "message": "..." }`

---

> [!IMPORTANT]
> **Quy tắc vàng**: Team member tuyệt đối **KHÔNG** tự ý sửa logic lõi của Kafka/ClickHouse. Chỉ tập trung vào tầng Decorator/Filter/Interceptor của NestJS để clean code.

> [!WARNING]
> **Lưu ý**: Việc áp dụng `TransformInterceptor` toàn cục có thể thay đổi cấu trúc trả về của toàn bộ API. Cần kiểm tra kỹ Swagger UI (`/api`) ngay sau khi triển khai để cập nhật tài liệu API cho Client.
