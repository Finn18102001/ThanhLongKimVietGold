# Quality gates — hướng dẫn ngắn

## Trước khi merge / xong feature POS

1. Chạy `npm run check`.
2. Nếu sửa migration `CREATE TABLE public.*` → cùng file phải có `GRANT` (§32.1) hoặc ghi allowlist có chủ đích.
3. Xem `npm run report:module-imports` nếu đụng nhiều module — tăng đột biến cần giải thích (contract / xin phép).

## Scripts

| Script | Vai trò |
|--------|---------|
| `npm run typecheck` | `tsc --noEmit` |
| `npm run check:grants` | Fail nếu migration tạo bảng `public` không có GRANT |
| `npm run report:module-imports` | Đếm import chéo (không fail) |
| `npm run check` | typecheck + `test:pos-catalog` + grants + import report |
| `npm run check:with-lint` | `check` + eslint (baseline còn đỏ) |

Baseline số liệu: [`QUALITY-BASELINE.md`](./QUALITY-BASELINE.md).
