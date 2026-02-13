# Hướng dẫn Kỹ thuật: Giải pháp Tính View cho Video và Bài viết

Tài liệu này đề xuất các phương án tính lượt xem (View) dựa trên hệ thống tracking hiện tại, giúp chuẩn hóa dữ liệu cho team Member.

## 1. Định nghĩa "View"
Trong hệ thống của chúng ta, một "View" không chỉ đơn giản là hành động mở nội dung, mà cần phản ánh giá trị thực tế của việc tiêu thụ nội dung đó.

## 2. Các phương án đề xuất

| Cách | Tên Giải Pháp | Tiêu chí tính View | Ưu điểm | Nhược điểm | Nỗ lực |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **A** | **Threshold-based (Đề xuất)** | Xem >= 3s (Video) hoặc Cuộn >= 50% (Article) | Chất lượng cao, chuẩn ngành, chống ảo. | Cần logic xử lý phía Client hoặc Stream. | Trung bình |
| **B** | **Instant View** | Ngay khi mở nội dung | Dễ triển khai nhất, số view cao. | Số ảo nhiều (người dùng lướt qua cũng tính). | Thấp |
| **C** | **Completion View** | Xem hết 100% nội dung | Độ chính xác tuyệt đối về sự quan tâm. | Tỷ lệ view rất thấp, ko phản ánh đúng Viral. | Thấp |
| **D** | **Weighted Duration** | Tổng thời gian xem / Độ dài | Công bằng cho nội dung dài và ngắn. | Khó giải thích khái niệm "1 view" cho Team. | Cao |

---

## 3. Tại sao chọn Cách A (Threshold-based)?

Chúng ta chọn **Cách A** vì đây là "điểm ngọt" (Sweet Spot) giữa chất lượng dữ liệu và trải nghiệm người dùng.

### Tại sao không dùng các cách khác?
- **Không dùng B**: Vì hiện tại ứng dụng của chúng ta có feed (lướt liên tục). Nếu tính ngay khi mở, 1 người lướt qua 10 video trong 1 giây sẽ tạo ra 10 view ảo, làm sai lệch báo cáo và hệ thống Recommendation.
- **Không dùng C**: Vì tâm lý người dùng hiện đại thường chỉ xem 50-70% rồi chuyển tiếp. Nếu bắt xem hết mới tính view, chúng ta sẽ bỏ sót rất nhiều nội dung thực sự đang "hot" nhưng dài.
- **Không dùng D**: Cách này phù hợp để tính "Nhuận bút" hoặc "Doanh thu" hơn là để hiển thị số View công khai. Người dùng chỉ cần biết video này có bao nhiêu "lượt xem chất lượng".

### Ưu thế của A:
1. **Tiêu chuẩn ngành**: Facebook, TikTok, YouTube đều dùng ngưỡng (3s, 15s, 30s) để xác định "Intended viewing" (xem có chủ đích).
2. **Cơ sở hạ tầng hiện có**: Chúng ta đã có `watch_sessions` trong ClickHouse lưu `total_watch_time_ms`. Việc query tính view chỉ đơn giản là `COUNT(user_id) WHERE total_watch_time_ms >= 3000`.
3. **Chống Spam**: Loại bỏ được các sự kiện do bot lướt nhanh hoặc người dùng vô tình bấm vào rồi thoát ngay.

---

## 4. Chi tiết triển khai kỹ thuật (Cách A)

### Đối với Video (.mp4)
- **Client**: Gửi event `view_start` khi bắt đầu. Gửi `view_end` (hoặc heartbeat) kèm thời lượng đã xem.
- **Backend (Kafka)**: Consumer nhận event và lưu vào ClickHouse.
- **Query ClickHouse**:
```sql
-- Ví dụ tính View cho video_id X
SELECT count(DISTINCT session_id) as view_count
FROM watch_sessions
WHERE video_id = 'video_X' 
  AND total_watch_time_ms >= 3000; -- Ngưỡng 3 giây
```

### Đối với Bài viết (Article)
- **Client**: Theo dõi vị trí scroll.
- **Tiêu chí**: Gửi event `view_qualified` nếu `scroll_percent` >= 50% VÀ thời gian mở trang >= 5 giây.
- **Query ClickHouse**:
```sql
SELECT count(DISTINCT user_id) 
FROM article_events 
WHERE article_id = 'article_Y' AND event_type = 'view_qualified';
```

---
*Tài liệu này được soạn thảo bởi tracking-event agent dành cho CTU Team.*
