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
