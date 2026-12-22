# Astriqa API

Backend TypeScript chạy trên Cloudflare Workers, dùng Hono, D1 và Cloudflare Access. Worker sử dụng runtime Cloudflare; `nodejs_compat` bật hỗ trợ các Node.js API phổ biến, nhưng đây không phải Node server chạy bằng Express.

## Phát triển cục bộ

Yêu cầu Node.js 20.19+ (khuyến nghị Node.js 22 LTS) và npm.

```powershell
npm install
npm run types
Copy-Item .dev.vars.example .dev.vars
```

Đổi `DEV_AUTH_TOKEN` trong `.dev.vars` thành chuỗi ngẫu nhiên dài, sau đó chạy migration và API:

```powershell
npm run db:migrate:local
npm run dev
```

API chạy tại `http://localhost:8787`. Health check: `GET /api/health`. FE đăng nhập bằng email/mật khẩu và nhận session cookie HttpOnly; bearer token local vẫn có thể dùng cho phát triển API.

Local admin được tạo tự động khi FE gọi API lần đầu, nếu `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD` và `SESSION_SECRET` được đặt trong `.dev.vars`. Mật khẩu phải dài ít nhất 12 ký tự; chỉ lưu hash PBKDF2 trong D1. `.dev.vars` không được commit.

```powershell
Invoke-RestMethod http://localhost:8787/api/leads -Headers @{ Authorization = 'Bearer replace-with-a-long-random-local-token' }
```

## Database và deploy

1. Chạy `npm run db:create` trong thư mục này và sao chép `database_id` do Wrangler trả về vào `d1_databases[0].database_id` trong `wrangler.jsonc`.
2. Tạo Cloudflare Access application cho API, giới hạn theo nhóm/người dùng phù hợp. Lấy team domain và audience tag của Access application.
3. Cấu hình Worker secrets `SESSION_SECRET` (ít nhất 32 ký tự ngẫu nhiên) và `ADMIN_BOOTSTRAP_SECRET`; đặt `CORS_ORIGINS` (origin frontend, phân tách bằng dấu phẩy). `ORGANIZATION_ID` hiện đặt trong `wrangler.jsonc`. Dùng cùng một domain gốc cho FE và API để cookie phiên hoạt động ổn định.
4. Áp dụng schema và deploy:

```powershell
npm run db:migrate:remote
npm run types
npm run typecheck
npm run deploy
```

Không đặt Access secrets hoặc token production trong file cấu hình được commit. `.dev.vars` chỉ dành cho phát triển và không được upload khi deploy.

Migration `0002_clear_legacy_crm_data.sql` xóa toàn bộ activities, tasks và leads cũ theo yêu cầu. Migration này đã chạy trên D1 local; khi áp dụng lần đầu lên D1 remote hiện có, nó cũng sẽ xóa dữ liệu ở đó. Admin đầu tiên production được tạo một lần qua `POST /api/auth/setup` bằng `ADMIN_BOOTSTRAP_SECRET`, sau đó endpoint từ chối tạo thêm admin.

## AI trợ lý

Worker gọi Workers AI qua binding `AI`, dùng `@cf/meta/llama-3.1-8b-instruct` với JSON mode. `POST /api/ai/leads/:id/assist` nhận `mode: review | draft_email | draft_zalo`; dữ liệu gửi tới model chỉ gồm ngữ cảnh lead và tối đa sáu hoạt động gần nhất. Trường email/số điện thoại không được gửi; mẫu email và số điện thoại phổ biến trong tiêu đề/ghi chú hoạt động được che trước khi gửi. AI chỉ trả đề xuất, không tự sửa hồ sơ hoặc gửi tin. Chạy API thường bằng `npm run dev`; để bật inference thật, đặt `CLOUDFLARE_API_TOKEN` rồi chạy `npm run dev:ai`. Cả khi chạy local, inference vẫn kết nối Cloudflare và dùng quota AI. Sau khi đổi binding, chạy `npm run types`.

## API hiện có

- `GET /api/health` — kiểm tra trạng thái, không yêu cầu đăng nhập.
- `GET /api/leads?q=&stage=&source=&owner=&limit=&offset=` — tìm kiếm, lọc và phân trang lead.
- `POST /api/leads`, `GET /api/leads/:id`, `PATCH /api/leads/:id` — tạo, đọc và cập nhật lead.
- `POST /api/leads/:id/activities` — thêm hoạt động vào lịch sử lead.
- `GET /api/tasks?status=open|done&limit=&offset=`, `POST /api/tasks`, `PATCH /api/tasks/:id` — quản lý nhắc việc.
- `GET /api/auth/status`, `GET /api/auth/me`, `POST /api/auth/login`, `POST /api/auth/logout`, `POST /api/auth/setup` — bootstrap admin đầu tiên và quản lý phiên đăng nhập.
- `POST /api/ai/leads/:id/assist` — phân tích lead, đề xuất bước tiếp theo/câu hỏi hoặc tạo bản nháp email/Zalo.

Mỗi truy vấn dữ liệu được giới hạn theo `ORGANIZATION_ID`. FE dùng `NEXT_PUBLIC_API_URL` để kết nối Worker. API yêu cầu Cloudflare Access trong production; môi trường local hỗ trợ bearer token khi bật `DEV_AUTH_MODE=true`.
