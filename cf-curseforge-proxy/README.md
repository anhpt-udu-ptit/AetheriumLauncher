# Aetherium CurseForge Proxy (Cloudflare Worker)

Proxy stateless siêu nhẹ giữ **CurseForge API key** an toàn ở phía server (`CURSEFORGE_API_KEY` secret) thay vì nhúng key vào binary client.

- Chỉ cho phép đúng 8 endpoint đọc/batch của Aetherium Launcher (`GET /v1/categories`, `/v1/mods/search`, `/v1/mods/:id`, `/v1/mods/:id/description`, `/v1/mods/:id/files`, `/v1/mods/:id/files/:fileId`, `POST /v1/mods`, `POST /v1/mods/files`) + `GET /health`.
- Chặn body `POST` vượt quá `64 KB` (`413`).
- Lọc bỏ `Cookie` và `Authorization` của client trước khi chuyển tiếp lên `https://api.curseforge.com`.
- Tắt observability logs (`observability.enabled: false`), không lưu trữ IP hay dữ liệu cá nhân.

## Triển khai trong 3 lệnh

```powershell
cd cf-curseforge-proxy
npx wrangler login
npx wrangler secret put CURSEFORGE_API_KEY
npx wrangler deploy
```

Sau khi deploy, nhận URL dạng `https://aetherium-curseforge-proxy.<subdomain>.workers.dev` và truyền lúc build release launcher:

```powershell
$env:AETHERIUM_CURSEFORGE_PROXY_URL = "https://aetherium-curseforge-proxy.<subdomain>.workers.dev/v1"
npm run tauri build
```

> Nếu không cấu hình proxy, người dùng vẫn có thể tự nhập CurseForge `x-api-key` cá nhân (BYOK) trong **Cài đặt** hoặc dùng **Modrinth** (không cần API key).
