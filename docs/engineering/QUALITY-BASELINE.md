# Quality gates — baseline & local check

> Chốt: **1B** (local only) + **2A** (static only, hoãn E2E).  
> Cập nhật: **2026-12-11** · Owner: ENG-QUALITY

## Cách chạy

```bash
npm run check              # typecheck + unit catalog + GRANT scan + import report
npm run check:with-lint    # thêm eslint (hiện đang đỏ — xem baseline)
npm run report:module-imports
npm run check:grants
npm run check:grants:baseline   # report GRANT gaps, luôn exit 0
```

Không ghi DB. Không E2E. Không GitHub Actions trong phase này.

## Baseline đo ngày 2026-12-11

| Metric | Kết quả | Gate trong `npm run check`? |
|--------|---------|------------------------------|
| `tsc --noEmit` | **0 errors** (exit 0) | **Có — fail nếu đỏ** |
| `test:pos-catalog` | **13 pass / 0 fail** | **Có — fail nếu đỏ** |
| GRANT: `CREATE TABLE public.*` thiếu GRANT cùng file | **0 violation** / 177 migrations | **Có — fail nếu đỏ** |
| Cross-module imports (`src/modules` + `src/shared`) | **103** imports · **32** edges | Report-only (không fail) |
| `eslint` | **153 errors · 486 warnings** (exit 1) | Chỉ trong `check:with-lint` — **chưa** bắt buộc trong `check` |

### Top cross-module edges (report-only)

| Count | Edge |
|------:|------|
| 10 | purchase → customer |
| 9 | purchase → pos |
| 7 | form02 → purchase |
| 7 | pos → customer |
| 7 | purchase → fund-cash |
| 6 | pos → fund-gold |
| 5 | cash-voucher → fund-cash |
| 5 | label-print → inventory |

Boundary **fail-closed** cố ý chưa bật: nhiều cạnh là composition đã chốt (P14 đổi, form02, quỹ).

## Vì sao `check` chưa gồm lint?

Baseline lint đỏ sẵn (Website vanilla + shared hooks). Nhét lint vào `check` lúc này → gate vĩnh viễn fail → DX/agent không dùng được.  
Bước sau (ngoài phase này): giảm dần lỗi eslint trong `src/modules` + `src/shared`, rồi chuyển lint vào `check`.

## ActionResult

Không rewrite hàng loạt `throw` trong callback `runAction` (pattern đúng §30.1). Không thêm lint ban `throw` trong phase này.

## Template ghi sau mỗi feature (manual)

```text
Feature: <tên>
npm run check: pass/fail
Boundary report: cross-module delta (ước)
Hard-test tay: K case (mã chứng từ…)
```
