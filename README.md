# Vexim Mail Engine — Hệ thống Email Marketing & B2B Outreach

Hệ thống gửi email B2B tự động phục vụ 2 luồng chính:
1. **B2B Cold Outreach:** Xoay vòng đa hộp thư vệ tinh, giãn cách thời gian ngẫu nhiên, hỗ trợ Spintax & biến động, tự động dừng chuỗi khi khách phản hồi qua IMAP Sync.
2. **Transactional & Nurturing:** Gửi email kích hoạt tài khoản Sàn B2B (Magic Link), thông báo RFQ qua Resend hoặc Amazon SES.

---

## 1. Cấu trúc thư mục chính

- `src/app/` — 5 màn hình giao diện Tiếng Việt (`Tổng quan`, `Hộp thư tập trung`, `Chiến dịch`, `Danh bạ khách hàng`, `Hộp thư gửi`) và các API Routes (`/api/email/transactional`, `/api/invites/magic-link`, `/api/inbox/reply`, `/api/accounts`).
- `src/lib/spintax.ts` — Bộ xử lý Spintax `{Chào|Xin chào}` và biến `{{company_name}}`, `{{hs_code}}`, `{{Tên_Công_Ty}}`, `{{Mã_HS}}`.
- `src/lib/crypto.ts` — Mã hóa/giải mã AES-256-GCM cho mật khẩu SMTP/IMAP.
- `src/worker/` — Worker chạy ngầm 24/7 (`BullMQ` + `Inbox Rotation` + `IMAP Sync` dùng `imapflow`).
- `supabase/migrations/` — File SQL khởi tạo toàn bộ bảng, enum, RLS và Realtime cho Supabase.

---

## 2. Cấu hình biến môi trường (`.env.local` / `.env`)

Sao chép `.env.example` thành `.env.local` và điền đầy đủ các biến:

```bash
cp .env.example .env.local
```

---

## 3. Khởi tạo Cơ sở dữ liệu Supabase

Chạy file migration `supabase/migrations/20261202000000_init_vexim_mail_engine.sql` trong **Supabase SQL Editor** hoặc qua Supabase CLI:

```bash
supabase db push
```

---

## 4. Chạy ứng dụng Web (Next.js)

```bash
npm install
npm run dev
```

---

## 5. Chạy Worker ngầm 24/7 trên Cloud VPS

Yêu cầu VPS đã cài Redis (`redis-server`). Chạy worker bằng PM2 để tự khởi động lại khi cần:

```bash
npm install -g pm2
pm2 start npm --name "vexim-mail-worker" -- run worker
pm2 save
```

---

## 6. Lịch gọi gửi mail khi chạy trên Vercel (không dùng Worker)

Khi không chạy Worker trên VPS, việc gửi và đồng bộ thư dựa vào ba đường dẫn dưới đây. Cần một dịch vụ gọi định kỳ (ví dụ cron-job.org, hoặc Vercel Cron trên gói Pro) gọi các đường dẫn này. Đặt biến `CRON_SECRET` trên Vercel và gửi kèm header `Authorization: Bearer <CRON_SECRET>` hoặc tham số `?secret=<CRON_SECRET>`.

| Đường dẫn | Tần suất nên đặt | Việc làm |
| --- | --- | --- |
| `/api/cron/send-batch` | mỗi 1 đến 2 phút | Mỗi hộp thư gửi tối đa 1 email mỗi lượt, sau khi đã nghỉ đủ khoảng nghỉ ngẫu nhiên của chiến dịch |
| `/api/cron/imap-sync` | mỗi 2 đến 5 phút | Lấy thư trả lời về Hộp thư tập trung, dừng chuỗi email khi khách trả lời |
| `/api/cron/reset-daily` | 1 lần mỗi ngày (0h UTC) | Đặt lại số email đã gửi trong ngày của từng hộp thư |

Số email gửi được mỗi ngày phụ thuộc vào tần suất gọi `send-batch`. Ví dụ 2 hộp thư, khoảng nghỉ 240 đến 600 giây, gọi mỗi phút thì mỗi hộp thư gửi khoảng 8 email mỗi giờ cho tới khi chạm giới hạn ngày. Nếu chỉ gọi 1 lần mỗi ngày thì mỗi hộp thư chỉ gửi được 1 email mỗi ngày.

---

## 7. Biến môi trường cho đăng nhập, hủy nhận và Sàn B2B

| Biến | Bắt buộc | Ý nghĩa |
| --- | --- | --- |
| `AUTH_SECRET` | Nên đặt | Chuỗi ngẫu nhiên dài (ví dụ `openssl rand -base64 32`) để ký cookie đăng nhập và link hủy nhận. Không đặt thì dùng `ENCRYPTION_KEY`. Đổi giá trị này làm mọi người phải đăng nhập lại và link hủy nhận trong email đã gửi hết hiệu lực. |
| `COMPANY_POSTAL_ADDRESS` | Có | Địa chỉ bưu chính của công ty, in ở chân mọi email chiến dịch (yêu cầu của CAN-SPAM). Ví dụ: `Vexim Global JSC, 12 Nguyen Hue, District 1, Ho Chi Minh City, Vietnam` |
| `APP_BASE_URL` | Nên đặt | Địa chỉ web của hệ thống, dùng để dựng link hủy nhận, ví dụ `https://emaimkt.vercel.app`. Không đặt thì lấy theo địa chỉ cron gọi tới. |
| `B2B_PLATFORM_SECRET` | Khi tích hợp sàn | Khóa dùng chung với máy chủ Sàn B2B để gọi `/api/invites/verify` và `/api/email/transactional`. |
| `NEXT_PUBLIC_B2B_PLATFORM_URL` | Không | Địa chỉ sàn B2B dùng trong link mời, mặc định `https://b2b.vexim.vn`. |

### Đăng ký và phân quyền

- Chỉ khi database chưa có tài khoản nào, trang đăng nhập mới cho tạo tài khoản (tài khoản này là Admin). Các tài khoản sau do Admin tạo ở trang `/users`.
- Mọi đường dẫn `/api/*` yêu cầu đăng nhập, trừ: `/api/auth/login`, `/api/auth/logout`, `/api/auth/register` (chỉ mở khi chưa có tài khoản), `/api/health`, `/api/cron/*` (kiểm tra `CRON_SECRET`), `/api/unsubscribe` (kiểm tra chữ ký trong link), `/api/invites/verify` (kiểm tra `B2B_PLATFORM_SECRET`). `/api/email/transactional` nhận thêm header `Authorization: Bearer <B2B_PLATFORM_SECRET>`.
- Phiên đăng nhập hết hạn sau 7 ngày. Tài khoản bị xóa hoặc hạ quyền có hiệu lực ngay.

### Tích hợp link mời Sàn B2B

Link mời có dạng `https://b2b.vexim.vn/activate?token=...&email=...&role=buyer|supplier`, dùng một lần, hết hạn sau 72 giờ. Trang `/activate` của sàn gọi từ máy chủ (không gọi từ trình duyệt):

```bash
curl -X POST https://emaimkt.vercel.app/api/invites/verify \
  -H "Authorization: Bearer $B2B_PLATFORM_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"token":"<token trong link>","consume":false}'
```

- `consume:false`: chỉ kiểm tra, trả về `email`, `role`, `company_name`, `first_name`, `country`, `hs_code`... để điền sẵn form kích hoạt.
- `consume:true`: gọi khi khách kích hoạt xong; link bị đánh dấu đã dùng và khách chuyển sang trạng thái `onboarded_b2b`.
- Lỗi trả về `{"valid":false,"error":"not_found|expired|already_used|unauthorized"}`.

### Cập nhật database đã tạo từ trước

Bảng `b2b_invites` và chỉ mục `idx_email_messages_message_id` được tự tạo khi chạy lần đầu. Có thể chạy lại `neon_init.sql` (các lệnh đều an toàn khi chạy lại).

---

## 8. Làm nóng hộp thư (warm-up)

Hộp thư có `warmup_enabled = true` chỉ được gửi email chiến dịch tới hạn mức của ngày hôm nay:

```
hạn mức hôm nay = min(daily_limit, 5 + 2 × số ngày kể từ warmup_started_at)
```

Với `daily_limit = 30`, hộp thư đạt đủ hạn mức sau khoảng 2 tuần. Công thức nằm ở `src/lib/warmup.ts`, cron `send-batch` và màn hình Tổng quan dùng chung công thức này.

- Cột `warmup_started_at` được tự thêm khi chạy lần đầu. Hộp thư có từ trước được tính ngày làm nóng từ `created_at`.
- Trang Hộp thư gửi cho phép bật/tắt làm nóng từng hộp thư và bắt đầu lại từ ngày 1.
- Thư trả lời gửi từ Hộp thư tập trung không bị giới hạn bởi làm nóng.

---

## 9. Hộp thư đặt ở nhà cung cấp riêng (Tenten, Mắt Bão, Zoho...)

Chọn **SMTP Riêng** khi thêm hộp thư, nhập máy chủ gửi/nhận, cổng (SMTP 465 hoặc 587, IMAP 993 hoặc 143) và tên đăng nhập. Nút **Kiểm tra kết nối** gọi `POST /api/accounts/test` (chỉ Admin) để đăng nhập thử SMTP và IMAP, không lưu gì. API chỉ nhận các cổng email thông dụng (SMTP 25, 465, 587, 2525; IMAP 143, 993).

Lưu ý Zoho: gói Zoho miễn phí (Forever Free) không hỗ trợ IMAP/POP — SMTP vẫn gửi được nhưng đăng nhập IMAP luôn bị từ chối. Cần nâng cấp lên Zoho Mail Lite (~$1/user/tháng) và bật IMAP Access trong Zoho (Settings → Mail Accounts → IMAP Access); tài khoản bật xác minh 2 bước thì dùng Application-Specific Password. Khi kiểm tra kết nối IMAP gặp lỗi xác thực với máy chủ Zoho, hệ thống tự báo rõ nguyên nhân này thay vì lỗi chung "sai mật khẩu".
