# POS — Dev build / hard-test

> Khi user nói **build port cho POS** (hoặc tương đương): dùng file này.

## Port

```powershell
npm run dev
```

- Mặc định: **http://localhost:3000**
- Nếu 3000 bận: dùng port Next báo (thường 3001). Không nhảy deep-link trước khi login.

## Env (`.env.local`) — mọi máy / agent

Máy mới hoặc workspace chưa có `.env.local` **không** bắt user tự điền tay. Agent lấy qua **Supabase MCP** rồi ghi `.env.local` / rebuild:

1. `list_projects` → chọn project TLKV (vd. `WebsiteThangLongKimViet`, ref `yrdqnmsvwovwhepmhigv`).
2. `get_project_url` → `NEXT_PUBLIC_SUPABASE_URL`
3. `get_publishable_keys` → `NEXT_PUBLIC_SUPABASE_ANON_KEY` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (chỉ key `disabled: false`)
4. Ghi `.env.local` (không commit). Thiếu key → restart `npm run dev`.

**Rule:** Dù build POS trên thiết bị nào, nếu chưa có env → dùng Supabase MCP lấy URL + publishable keys, ghi `.env.local`, rồi build lại. Không chờ user paste secret vào chat nếu MCP đã auth.

Service role (nếu cần admin Auth / migration đặc biệt) không nằm trong publishable keys — lấy từ Dashboard hoặc secret đã cấu hình MCP; không commit.

Website Express dùng chung project Supabase: cùng quy trình MCP; xem thêm `ENGINEERING-PLAYBOOK.md`.

## Tài khoản hard-test (mặc định)

| Mục | Giá trị |
|-----|---------|
| Email | `tuananh18101@gmail.com` |
| Password | `18102001` |

### P10 — tài khoản test Quỹ (chuyển A↔B)

| Vai trò | Email | Pass | Quỹ |
|---------|-------|------|-----|
| Quỹ tiền 1 | `testquytien@gmail.com` | `1234567` | `QT-000005` |
| Quỹ tiền 2 | `testquytien2@gmail.com` | `1234567` | `QT-000006` |
| Quỹ vàng 1 | `testquyvang@gmail.com` | `1234567` | `QV-000005` |
| Quỹ vàng 2 | `testquyvang2@gmail.com` | `1234567` | `QV-000006` |

Cần **bật** Flag `pos_employee_fund_enabled` tại Cài đặt trước khi vào `/fund-cash` / `/fund-gold`.

Luồng DevTools / browser MCP:

1. Boot `npm run dev` trên port 3000 (hoặc 3001 nếu bận).
2. **Nếu chưa có `.env.local`:** lấy URL + publishable keys bằng Supabase MCP (mục Env ở trên), ghi file, restart dev.
3. Mở `/login`, đăng nhập bằng tài khoản trên, chờ shell admin sẵn.
4. Điều hướng qua menu/sidebar tới màn cần test (không deep-link bỏ qua login).

## Ghi chú

- Local dev dùng chung DB production — hard-test tạo giao dịch thật thì ghi mã chứng từ để void/đảo.
- Không commit mật khẩu vào code app; chỉ ghi ở file tài liệu hard-test này.
- Không commit `.env.local`.
- **Agent sandbox proxy:** nếu `npm run dev` chạy trong Cursor agent sandbox, Node kế thừa `HTTP(S)_PROXY=127.0.0.1:…` → Server Action `signIn` / Supabase `fetch failed` (Chrome vẫn OK). Restart Next **ngoài sandbox** (`required_permissions: all`), `unset HTTP_PROXY HTTPS_PROXY ALL_PROXY …`, rồi hard-test. Không nhầm với sai mật khẩu (`18102001`).
