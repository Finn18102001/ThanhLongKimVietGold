# P10-04 — Cập nhật mô hình Quỹ tiền / Quỹ vàng (SRS mới)

> Chốt quyết định: **2026-12-04**  
> Nguồn: SRS «Cập nhật nghiệp vụ Quỹ tiền & Quỹ vàng» + audit AS-IS P10  
> **Thắng** các đoạn bị đè trong [`P10-00`](./P10-00-FUND-ACCOUNTS-SRS.md), [`P10-01`](./P10-01-AS-IS-AND-DECISIONS.md) Câu 1 / Câu 8 (CTCT), và [`P10-USER-GUIDE`](./P10-USER-GUIDE.md) §4–§5.  
> **Giữ nguyên:** [`P10-03`](./P10-03-TWO-STEP-CONFIRM-FLOW.md) (2 bước QT tiền → QV trả vàng), CTCV chuyển vàng, Flag `pos_employee_fund_enabled`.

Contract: [`../SYSTEM_DEVELOPMENT_RULES.md`](../SYSTEM_DEVELOPMENT_RULES.md) · Backup: [`00-BACKUP-ROLLBACK.md`](./00-BACKUP-ROLLBACK.md) · Build: [`POS-DEV-BUILD.md`](./POS-DEV-BUILD.md)

**Trạng thái:** Quyết định + CreatePlan đã chốt · triển khai theo nhóm G1–G5 · **Production migration/backfill cần phê duyệt riêng**.

---

## 1. Phạm vi thay thế

| Chủ đề P10 cũ | P10-04 |
|---|---|
| Tiền YC chỉ vào sổ Quỹ tiền NV (Câu 1) | **Đè:** YC confirm ghi `CASH-001` / `BANK-001` theo method |
| Số dư riêng QT làm điều kiện chi | **Bỏ** |
| Admin nạp / phân bổ tiền QT; CTCT | **Ngừng vận hành mới**; giữ lịch sử tra cứu |
| QV bán từ kho chung + custody soft | **Đè:** mặc định chỉ bán SKU/qty trong `pos_employee_gold_stock`; hard-gate. **Ngoại lệ tạo TK (2026-12-11):** `use_store_inventory=true` → bán như Flag OFF (tồn Kho CH), không bắt custody |
| Mua từ khách tự mở bán | **Giữ AS-IS đúng SRS:** mua không IN custody → không tự mở bán |
| CTCV QV↔QV | **Giữ** |
| P10-03 2 bước | **Giữ** |
| Admin cấp vàng từ Admin pool | **Đổi (2026-12-04 tối): Q2 → B** — cấp theo tồn **Kho CH**; confirm tự bù QV-ADMIN nếu thiếu (không bắt Admin nạp tay trước) |

---

## 2. Quyết định Q1–Q6 (đã chốt)

| # | Chốt | Hệ quả |
|---|---|---|
| **1** | **A** — Confirm YC ghi nguồn tiền **cửa hàng** | `pos_private.cash_post` → `CASH-001`/`BANK-001`; QT/Admin = actor; không `employee_cash_post` trên confirm mới |
| **2** | **B** *(đổi 2026-12-04)* — Cấp vàng theo tồn **Kho CH** | Gate `pos_inventory_stock`; confirm `ALLOCATE_IN` tự CAPITAL_IN phần thiếu vào QV-ADMIN rồi OUT pool + IN NV. UI list Kho CH khớp rule. **UI nạp/rút Admin tay đã gỡ** (2026-12-04 tối) — CAPITAL chỉ còn auto khi confirm cấp; Server Action từ chối tạo YC `CAPITAL_IN`/`CAPITAL_OUT`. |
| **3** | **Giữ CTCV** | Không gỡ chuyển vàng giữa QV |
| **4** | **Giữ P10-03** | In phiếu → QT confirm tiền → QV trả vàng |
| **5** | **Tất cả SKU** | Filter/cấp/gate mọi loại hàng được cấp (vàng/bạc/phụ kiện/MG…) |
| **6** | **Cutover số dư QT → Admin rồi 0** | One-shot: bucket TM/CK STAFF → IN Admin pool + OUT staff; không xóa ledger cũ |

---

## 3. AS-IS → TO-BE

```mermaid
flowchart LR
  subgraph cashNew [Quỹ tiền mới]
    YC[YC THU/CHI] --> QT[QT hoặc Admin confirm]
    QT --> Store["CASH-001 / BANK-001"]
  end
  subgraph goldNew [Quỹ vàng mới]
    Cap[Admin capital pool] --> Alloc[Allocate to QV]
    Alloc --> Custody[pos_employee_gold_stock]
    Custody --> POS[POS catalog filter]
    Custody --> Sale[complete_sale hard gate]
    Sale --> StoreStock[pos_inventory_stock OUT]
    Sale --> CustodyOut[custody OUT]
  end
  Buy[QV mua khách] --> StoreStockIn[pos_inventory_stock IN]
  Buy -.->|không tự mở bán| Custody
```

---

## 4. Impact / rủi ro / rollback

| Nhóm | Mức | Rủi ro chính | Rollback |
|---|---|---|---|
| G1 Cutover QT | Cao (data) | Sai bucket; chạy trùng | Snapshot `tlkv_backup_*`; idempotency; không xóa ledger |
| G2 YC → cửa hàng | Cao | Double-post NV+cửa hàng; void lệch đích | Dual-path void theo cutoff / `store_ledger` |
| G3 Gỡ CTCT/cấp tiền | Trung | RPC cũ vẫn gọi được nếu chỉ ẩn UI | RPC raise `EMP_CASH_FEATURE_REMOVED` |
| G4 Hard-gate + POS filter | Cao | QV đang bán kho chung gãy | Chỉ filter khi có STAFF gold account |
| G5 Multi-SKU allocate UI | Thấp–TB | Race qty | Reuse allocate + idempotency |

**Không** xóa bảng/lịch sử CTCT, ledger NV, YC cũ.

---

## 5. Thứ tự triển khai

0. Docs (file này + banner P10-00/01/USER-GUIDE/README)  
1. **G1** Cutover số dư QT  
2. **G2** YC confirm → CASH/BANK + dual-path void  
3. **G3** Gỡ UI/RPC ghi mới tiền cũ  
4. **G4** POS filter + hard-gate bán  
5. **G5** Admin cấp multi-SKU UX  
6. Hard-test QT-*/QV-* + Flag OFF regression  

Production apply: phê duyệt riêng từng migration/backfill.

---

## 6. DoD / test (rút từ SRS)

- QT-01..10 (trọng tâm QT-05 không chặn vì thiếu số dư riêng; QT-06/07 không còn cấp tiền/CTCT tạo mới; QT-09 idempotent).  
- QV-01..22 (trọng tâm QV-03/04/06/08/10/11/17).  
- Flag OFF: bán/mua/CASH-001 như AS-IS.  
- CTCV + P10-03 vẫn chạy.

---

## 7. Lịch sử

| Ngày | Nội dung |
|---|---|
| 2026-12-04 | Audit + chốt Q1–Q6; CreatePlan; bắt đầu triển khai G1–G5 |
| 2026-12-11 | Tuỳ chọn tạo QV «Dùng tồn kho của cửa hàng» (`pos_employee_gold_accounts.use_store_inventory`): POS full catalog; sale/exchange bỏ hard-gate + SALE_CUSTODY OUT cho TK đó |
| 2026-12-26 | Cấp / thu hồi vàng nhiều SKU = **một** phiếu `YCQV`. Chủ quỹ xác nhận hoặc từ chối **một lần**. Một SKU thiếu tồn Kho CH thì cả phiếu không ghi sổ. Phiếu cũ 1 SKU vẫn xác nhận được. |
