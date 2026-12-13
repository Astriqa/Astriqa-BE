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

API chạy tại `http://localhost:8787`. Health check: `GET /api/health`. Các route dữ liệu yêu cầu header `Authorization: Bearer <DEV_AUTH_TOKEN>` khi bật chế độ local.

```powershell
Invoke-RestMethod http://localhost:8787/api/leads -Headers @{ Authorization = 'Bearer replace-with-a-long-random-local-token' }
```

## Database và deploy

1. Chạy `npm run db:create` trong thư mục này và sao chép `database_id` do Wrangler trả về vào `d1_databases[0].database_id` trong `wrangler.jsonc`.
2. Tạo Cloudflare Access application cho API, giới hạn theo nhóm/người dùng phù hợp. Lấy team domain và audience tag của Access application.
3. Trong Worker settings, cấu hình `TEAM_DOMAIN`, `POLICY_AUD`, `CORS_ORIGINS` (các origin frontend, phân tách bằng dấu phẩy). `ORGANIZATION_ID` hiện đặt trong `wrangler.jsonc`.
4. Áp dụng schema và deploy:

```powershell
npm run db:migrate:remote
npm run types
npm run typecheck
npm run deploy
```

Không đặt Access secrets hoặc token production trong file cấu hình được commit. `.dev.vars` chỉ dành cho phát triển và không được upload khi deploy.

## API hiện có

- `GET /api/health` — kiểm tra trạng thái, không yêu cầu đăng nhập.
- `GET /api/leads?q=&stage=&source=&owner=&limit=&offset=` — tìm kiếm, lọc và phân trang lead.
- `POST /api/leads`, `GET /api/leads/:id`, `PATCH /api/leads/:id` — tạo, đọc và cập nhật lead.
- `POST /api/leads/:id/activities` — thêm hoạt động vào lịch sử lead.
- `GET /api/tasks?status=open|done&limit=`, `POST /api/tasks`, `PATCH /api/tasks/:id` — quản lý nhắc việc.

Mỗi truy vấn dữ liệu được giới hạn theo `ORGANIZATION_ID`. Frontend hiện tại vẫn lưu dữ liệu mẫu trong `localStorage`; cần thêm lớp API client và luồng đăng nhập Cloudflare Access trước khi UI sử dụng backend này.
