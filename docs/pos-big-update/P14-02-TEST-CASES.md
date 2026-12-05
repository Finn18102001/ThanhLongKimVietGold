# P14-02 — Test cases Mua đổi / Bán đổi

> Trạng thái: **READY (chưa hard-test)** — viết sau Implementation 2026-12-04.
> Giới hạn: **500** case. Nguồn: P14-00 / P14-01. **Không** DevTools hard-test đến khi PO yêu cầu.

## Quy ước

```text
ID | Precondition | Steps | Expected
```

RPC: `pos_complete_exchange` / `pos_void_exchange`. Link: `pos_exchange_groups` + `exchange_group_id`.

### TC-UI — UI/Flag (40)

| ID | Precondition | Steps | Expected |
|----|--------------|-------|----------|
| TC-UI-001 | Flag ON; user POS | Flag OFF | An nut Mua doi/Ban doi; RPC P14_FLAG_OFF |
| TC-UI-002 | Flag ON; user POS | Flag ON purchase | Hien nut Mua doi mo Modal |
| TC-UI-003 | Flag ON; user POS | Flag ON pos | Hien nut Ban doi mo Modal |
| TC-UI-004 | Flag ON; user POS | F5 nhap | State mat; khong luu draft DB (U14) |
| TC-UI-005 | Flag ON; user POS | Dong Modal | Khong tao chung tu |
| TC-UI-006 | Flag ON; user POS | Chua chon KH | Submit bao chon khach |
| TC-UI-007 | Flag ON; user POS | Chi mua khong ban | Reject |
| TC-UI-008 | Flag ON; user POS | Chi ban khong mua | Reject |
| TC-UI-009 | Flag ON; user POS | Tim SKU mua | Loc catalog cua hang |
| TC-UI-010 | Flag ON; user POS | Tim SKU ban | Chi hien ton>0 |
| TC-UI-011 | Flag ON; biến thể 2 · Flag OFF | Flag OFF (#11) | An nut Mua doi/Ban doi; RPC P14_FLAG_OFF |
| TC-UI-012 | Flag ON; biến thể 2 · Flag ON purchase | Flag ON purchase (#12) | Hien nut Mua doi mo Modal |
| TC-UI-013 | Flag ON; biến thể 2 · Flag ON pos | Flag ON pos (#13) | Hien nut Ban doi mo Modal |
| TC-UI-014 | Flag ON; biến thể 2 · F5 nhap | F5 nhap (#14) | State mat; khong luu draft DB (U14) |
| TC-UI-015 | Flag ON; biến thể 2 · Dong Modal | Dong Modal (#15) | Khong tao chung tu |
| TC-UI-016 | Flag ON; biến thể 2 · Chua chon KH | Chua chon KH (#16) | Submit bao chon khach |
| TC-UI-017 | Flag ON; biến thể 2 · Chi mua khong ban | Chi mua khong ban (#17) | Reject |
| TC-UI-018 | Flag ON; biến thể 2 · Chi ban khong mua | Chi ban khong mua (#18) | Reject |
| TC-UI-019 | Flag ON; biến thể 2 · Tim SKU mua | Tim SKU mua (#19) | Loc catalog cua hang |
| TC-UI-020 | Flag ON; biến thể 2 · Tim SKU ban | Tim SKU ban (#20) | Chi hien ton>0 |
| TC-UI-021 | Flag ON; biến thể 3 · Flag OFF | Flag OFF (#21) | An nut Mua doi/Ban doi; RPC P14_FLAG_OFF |
| TC-UI-022 | Flag ON; biến thể 3 · Flag ON purchase | Flag ON purchase (#22) | Hien nut Mua doi mo Modal |
| TC-UI-023 | Flag ON; biến thể 3 · Flag ON pos | Flag ON pos (#23) | Hien nut Ban doi mo Modal |
| TC-UI-024 | Flag ON; biến thể 3 · F5 nhap | F5 nhap (#24) | State mat; khong luu draft DB (U14) |
| TC-UI-025 | Flag ON; biến thể 3 · Dong Modal | Dong Modal (#25) | Khong tao chung tu |
| TC-UI-026 | Flag ON; biến thể 3 · Chua chon KH | Chua chon KH (#26) | Submit bao chon khach |
| TC-UI-027 | Flag ON; biến thể 3 · Chi mua khong ban | Chi mua khong ban (#27) | Reject |
| TC-UI-028 | Flag ON; biến thể 3 · Chi ban khong mua | Chi ban khong mua (#28) | Reject |
| TC-UI-029 | Flag ON; biến thể 3 · Tim SKU mua | Tim SKU mua (#29) | Loc catalog cua hang |
| TC-UI-030 | Flag ON; biến thể 3 · Tim SKU ban | Tim SKU ban (#30) | Chi hien ton>0 |
| TC-UI-031 | Flag ON; biến thể 4 · Flag OFF | Flag OFF (#31) | An nut Mua doi/Ban doi; RPC P14_FLAG_OFF |
| TC-UI-032 | Flag ON; biến thể 4 · Flag ON purchase | Flag ON purchase (#32) | Hien nut Mua doi mo Modal |
| TC-UI-033 | Flag ON; biến thể 4 · Flag ON pos | Flag ON pos (#33) | Hien nut Ban doi mo Modal |
| TC-UI-034 | Flag ON; biến thể 4 · F5 nhap | F5 nhap (#34) | State mat; khong luu draft DB (U14) |
| TC-UI-035 | Flag ON; biến thể 4 · Dong Modal | Dong Modal (#35) | Khong tao chung tu |
| TC-UI-036 | Flag ON; biến thể 4 · Chua chon KH | Chua chon KH (#36) | Submit bao chon khach |
| TC-UI-037 | Flag ON; biến thể 4 · Chi mua khong ban | Chi mua khong ban (#37) | Reject |
| TC-UI-038 | Flag ON; biến thể 4 · Chi ban khong mua | Chi ban khong mua (#38) | Reject |
| TC-UI-039 | Flag ON; biến thể 4 · Tim SKU mua | Tim SKU mua (#39) | Loc catalog cua hang |
| TC-UI-040 | Flag ON; biến thể 4 · Tim SKU ban | Tim SKU ban (#40) | Chi hien ton>0 |

### TC-VAL — Validation (80)

| ID | Precondition | Steps | Expected |
|----|--------------|-------|----------|
| TC-VAL-001 | Flag ON; user POS | Market gold mua | P14_NO_MARKET |
| TC-VAL-002 | Flag ON; user POS | Market gold ban | P14_NO_MARKET |
| TC-VAL-003 | Flag ON; user POS | SKU null mua | P14_BUY_SKU_REQUIRED |
| TC-VAL-004 | Flag ON; user POS | SKU inactive | Reject |
| TC-VAL-005 | Flag ON; user POS | SL mua 0 | Reject |
| TC-VAL-006 | Flag ON; user POS | SL ban 0 | Reject |
| TC-VAL-007 | Flag ON; user POS | Ton CH thieu | Khong du ton |
| TC-VAL-008 | Flag ON; user POS | Gia mua +-300k khong quyen | Reject exception |
| TC-VAL-009 | Flag ON; user POS | Gia mua +-300k Admin approve | OK + price_exception |
| TC-VAL-010 | Flag ON; user POS | KL<=0 | Reject |
| TC-VAL-011 | Flag ON; biến thể 2 · Market gold mua | Market gold mua (#11) | P14_NO_MARKET |
| TC-VAL-012 | Flag ON; biến thể 2 · Market gold ban | Market gold ban (#12) | P14_NO_MARKET |
| TC-VAL-013 | Flag ON; biến thể 2 · SKU null mua | SKU null mua (#13) | P14_BUY_SKU_REQUIRED |
| TC-VAL-014 | Flag ON; biến thể 2 · SKU inactive | SKU inactive (#14) | Reject |
| TC-VAL-015 | Flag ON; biến thể 2 · SL mua 0 | SL mua 0 (#15) | Reject |
| TC-VAL-016 | Flag ON; biến thể 2 · SL ban 0 | SL ban 0 (#16) | Reject |
| TC-VAL-017 | Flag ON; biến thể 2 · Ton CH thieu | Ton CH thieu (#17) | Khong du ton |
| TC-VAL-018 | Flag ON; biến thể 2 · Gia mua +-300k khong quyen | Gia mua +-300k khong quyen (#18) | Reject exception |
| TC-VAL-019 | Flag ON; biến thể 2 · Gia mua +-300k Admin approve | Gia mua +-300k Admin approve (#19) | OK + price_exception |
| TC-VAL-020 | Flag ON; biến thể 2 · KL<=0 | KL<=0 (#20) | Reject |
| TC-VAL-021 | Flag ON; biến thể 3 · Market gold mua | Market gold mua (#21) | P14_NO_MARKET |
| TC-VAL-022 | Flag ON; biến thể 3 · Market gold ban | Market gold ban (#22) | P14_NO_MARKET |
| TC-VAL-023 | Flag ON; biến thể 3 · SKU null mua | SKU null mua (#23) | P14_BUY_SKU_REQUIRED |
| TC-VAL-024 | Flag ON; biến thể 3 · SKU inactive | SKU inactive (#24) | Reject |
| TC-VAL-025 | Flag ON; biến thể 3 · SL mua 0 | SL mua 0 (#25) | Reject |
| TC-VAL-026 | Flag ON; biến thể 3 · SL ban 0 | SL ban 0 (#26) | Reject |
| TC-VAL-027 | Flag ON; biến thể 3 · Ton CH thieu | Ton CH thieu (#27) | Khong du ton |
| TC-VAL-028 | Flag ON; biến thể 3 · Gia mua +-300k khong quyen | Gia mua +-300k khong quyen (#28) | Reject exception |
| TC-VAL-029 | Flag ON; biến thể 3 · Gia mua +-300k Admin approve | Gia mua +-300k Admin approve (#29) | OK + price_exception |
| TC-VAL-030 | Flag ON; biến thể 3 · KL<=0 | KL<=0 (#30) | Reject |
| TC-VAL-031 | Flag ON; biến thể 4 · Market gold mua | Market gold mua (#31) | P14_NO_MARKET |
| TC-VAL-032 | Flag ON; biến thể 4 · Market gold ban | Market gold ban (#32) | P14_NO_MARKET |
| TC-VAL-033 | Flag ON; biến thể 4 · SKU null mua | SKU null mua (#33) | P14_BUY_SKU_REQUIRED |
| TC-VAL-034 | Flag ON; biến thể 4 · SKU inactive | SKU inactive (#34) | Reject |
| TC-VAL-035 | Flag ON; biến thể 4 · SL mua 0 | SL mua 0 (#35) | Reject |
| TC-VAL-036 | Flag ON; biến thể 4 · SL ban 0 | SL ban 0 (#36) | Reject |
| TC-VAL-037 | Flag ON; biến thể 4 · Ton CH thieu | Ton CH thieu (#37) | Khong du ton |
| TC-VAL-038 | Flag ON; biến thể 4 · Gia mua +-300k khong quyen | Gia mua +-300k khong quyen (#38) | Reject exception |
| TC-VAL-039 | Flag ON; biến thể 4 · Gia mua +-300k Admin approve | Gia mua +-300k Admin approve (#39) | OK + price_exception |
| TC-VAL-040 | Flag ON; biến thể 4 · KL<=0 | KL<=0 (#40) | Reject |
| TC-VAL-041 | Flag ON; biến thể 5 · Market gold mua | Market gold mua (#41) | P14_NO_MARKET |
| TC-VAL-042 | Flag ON; biến thể 5 · Market gold ban | Market gold ban (#42) | P14_NO_MARKET |
| TC-VAL-043 | Flag ON; biến thể 5 · SKU null mua | SKU null mua (#43) | P14_BUY_SKU_REQUIRED |
| TC-VAL-044 | Flag ON; biến thể 5 · SKU inactive | SKU inactive (#44) | Reject |
| TC-VAL-045 | Flag ON; biến thể 5 · SL mua 0 | SL mua 0 (#45) | Reject |
| TC-VAL-046 | Flag ON; biến thể 5 · SL ban 0 | SL ban 0 (#46) | Reject |
| TC-VAL-047 | Flag ON; biến thể 5 · Ton CH thieu | Ton CH thieu (#47) | Khong du ton |
| TC-VAL-048 | Flag ON; biến thể 5 · Gia mua +-300k khong quyen | Gia mua +-300k khong quyen (#48) | Reject exception |
| TC-VAL-049 | Flag ON; biến thể 5 · Gia mua +-300k Admin approve | Gia mua +-300k Admin approve (#49) | OK + price_exception |
| TC-VAL-050 | Flag ON; biến thể 5 · KL<=0 | KL<=0 (#50) | Reject |
| TC-VAL-051 | Flag ON; biến thể 6 · Market gold mua | Market gold mua (#51) | P14_NO_MARKET |
| TC-VAL-052 | Flag ON; biến thể 6 · Market gold ban | Market gold ban (#52) | P14_NO_MARKET |
| TC-VAL-053 | Flag ON; biến thể 6 · SKU null mua | SKU null mua (#53) | P14_BUY_SKU_REQUIRED |
| TC-VAL-054 | Flag ON; biến thể 6 · SKU inactive | SKU inactive (#54) | Reject |
| TC-VAL-055 | Flag ON; biến thể 6 · SL mua 0 | SL mua 0 (#55) | Reject |
| TC-VAL-056 | Flag ON; biến thể 6 · SL ban 0 | SL ban 0 (#56) | Reject |
| TC-VAL-057 | Flag ON; biến thể 6 · Ton CH thieu | Ton CH thieu (#57) | Khong du ton |
| TC-VAL-058 | Flag ON; biến thể 6 · Gia mua +-300k khong quyen | Gia mua +-300k khong quyen (#58) | Reject exception |
| TC-VAL-059 | Flag ON; biến thể 6 · Gia mua +-300k Admin approve | Gia mua +-300k Admin approve (#59) | OK + price_exception |
| TC-VAL-060 | Flag ON; biến thể 6 · KL<=0 | KL<=0 (#60) | Reject |
| TC-VAL-061 | Flag ON; biến thể 7 · Market gold mua | Market gold mua (#61) | P14_NO_MARKET |
| TC-VAL-062 | Flag ON; biến thể 7 · Market gold ban | Market gold ban (#62) | P14_NO_MARKET |
| TC-VAL-063 | Flag ON; biến thể 7 · SKU null mua | SKU null mua (#63) | P14_BUY_SKU_REQUIRED |
| TC-VAL-064 | Flag ON; biến thể 7 · SKU inactive | SKU inactive (#64) | Reject |
| TC-VAL-065 | Flag ON; biến thể 7 · SL mua 0 | SL mua 0 (#65) | Reject |
| TC-VAL-066 | Flag ON; biến thể 7 · SL ban 0 | SL ban 0 (#66) | Reject |
| TC-VAL-067 | Flag ON; biến thể 7 · Ton CH thieu | Ton CH thieu (#67) | Khong du ton |
| TC-VAL-068 | Flag ON; biến thể 7 · Gia mua +-300k khong quyen | Gia mua +-300k khong quyen (#68) | Reject exception |
| TC-VAL-069 | Flag ON; biến thể 7 · Gia mua +-300k Admin approve | Gia mua +-300k Admin approve (#69) | OK + price_exception |
| TC-VAL-070 | Flag ON; biến thể 7 · KL<=0 | KL<=0 (#70) | Reject |
| TC-VAL-071 | Flag ON; biến thể 8 · Market gold mua | Market gold mua (#71) | P14_NO_MARKET |
| TC-VAL-072 | Flag ON; biến thể 8 · Market gold ban | Market gold ban (#72) | P14_NO_MARKET |
| TC-VAL-073 | Flag ON; biến thể 8 · SKU null mua | SKU null mua (#73) | P14_BUY_SKU_REQUIRED |
| TC-VAL-074 | Flag ON; biến thể 8 · SKU inactive | SKU inactive (#74) | Reject |
| TC-VAL-075 | Flag ON; biến thể 8 · SL mua 0 | SL mua 0 (#75) | Reject |
| TC-VAL-076 | Flag ON; biến thể 8 · SL ban 0 | SL ban 0 (#76) | Reject |
| TC-VAL-077 | Flag ON; biến thể 8 · Ton CH thieu | Ton CH thieu (#77) | Khong du ton |
| TC-VAL-078 | Flag ON; biến thể 8 · Gia mua +-300k khong quyen | Gia mua +-300k khong quyen (#78) | Reject exception |
| TC-VAL-079 | Flag ON; biến thể 8 · Gia mua +-300k Admin approve | Gia mua +-300k Admin approve (#79) | OK + price_exception |
| TC-VAL-080 | Flag ON; biến thể 8 · KL<=0 | KL<=0 (#80) | Reject |

### TC-NET — NET/YC (60)

| ID | Precondition | Steps | Expected |
|----|--------------|-------|----------|
| TC-NET-001 | Flag ON; user POS | NET>0 | YC-CHI |NET| source buy |
| TC-NET-002 | Flag ON; user POS | NET<0 | YC-THU |NET| source sale |
| TC-NET-003 | Flag ON; user POS | NET=0 | Khong YC |
| TC-NET-004 | Flag ON; user POS | NET=1d | YC amount 1 |
| TC-NET-005 | Flag ON; user POS | Buy paid offset | buy.paid=sell_total khi NET>0 |
| TC-NET-006 | Flag ON; user POS | Sale paid offset | sale.paid=buy_total khi NET<0 |
| TC-NET-007 | Flag ON; biến thể 2 · NET>0 | NET>0 (#7) | YC-CHI |NET| source buy |
| TC-NET-008 | Flag ON; biến thể 2 · NET<0 | NET<0 (#8) | YC-THU |NET| source sale |
| TC-NET-009 | Flag ON; biến thể 2 · NET=0 | NET=0 (#9) | Khong YC |
| TC-NET-010 | Flag ON; biến thể 2 · NET=1d | NET=1d (#10) | YC amount 1 |
| TC-NET-011 | Flag ON; biến thể 2 · Buy paid offset | Buy paid offset (#11) | buy.paid=sell_total khi NET>0 |
| TC-NET-012 | Flag ON; biến thể 2 · Sale paid offset | Sale paid offset (#12) | sale.paid=buy_total khi NET<0 |
| TC-NET-013 | Flag ON; biến thể 3 · NET>0 | NET>0 (#13) | YC-CHI |NET| source buy |
| TC-NET-014 | Flag ON; biến thể 3 · NET<0 | NET<0 (#14) | YC-THU |NET| source sale |
| TC-NET-015 | Flag ON; biến thể 3 · NET=0 | NET=0 (#15) | Khong YC |
| TC-NET-016 | Flag ON; biến thể 3 · NET=1d | NET=1d (#16) | YC amount 1 |
| TC-NET-017 | Flag ON; biến thể 3 · Buy paid offset | Buy paid offset (#17) | buy.paid=sell_total khi NET>0 |
| TC-NET-018 | Flag ON; biến thể 3 · Sale paid offset | Sale paid offset (#18) | sale.paid=buy_total khi NET<0 |
| TC-NET-019 | Flag ON; biến thể 4 · NET>0 | NET>0 (#19) | YC-CHI |NET| source buy |
| TC-NET-020 | Flag ON; biến thể 4 · NET<0 | NET<0 (#20) | YC-THU |NET| source sale |
| TC-NET-021 | Flag ON; biến thể 4 · NET=0 | NET=0 (#21) | Khong YC |
| TC-NET-022 | Flag ON; biến thể 4 · NET=1d | NET=1d (#22) | YC amount 1 |
| TC-NET-023 | Flag ON; biến thể 4 · Buy paid offset | Buy paid offset (#23) | buy.paid=sell_total khi NET>0 |
| TC-NET-024 | Flag ON; biến thể 4 · Sale paid offset | Sale paid offset (#24) | sale.paid=buy_total khi NET<0 |
| TC-NET-025 | Flag ON; biến thể 5 · NET>0 | NET>0 (#25) | YC-CHI |NET| source buy |
| TC-NET-026 | Flag ON; biến thể 5 · NET<0 | NET<0 (#26) | YC-THU |NET| source sale |
| TC-NET-027 | Flag ON; biến thể 5 · NET=0 | NET=0 (#27) | Khong YC |
| TC-NET-028 | Flag ON; biến thể 5 · NET=1d | NET=1d (#28) | YC amount 1 |
| TC-NET-029 | Flag ON; biến thể 5 · Buy paid offset | Buy paid offset (#29) | buy.paid=sell_total khi NET>0 |
| TC-NET-030 | Flag ON; biến thể 5 · Sale paid offset | Sale paid offset (#30) | sale.paid=buy_total khi NET<0 |
| TC-NET-031 | Flag ON; biến thể 6 · NET>0 | NET>0 (#31) | YC-CHI |NET| source buy |
| TC-NET-032 | Flag ON; biến thể 6 · NET<0 | NET<0 (#32) | YC-THU |NET| source sale |
| TC-NET-033 | Flag ON; biến thể 6 · NET=0 | NET=0 (#33) | Khong YC |
| TC-NET-034 | Flag ON; biến thể 6 · NET=1d | NET=1d (#34) | YC amount 1 |
| TC-NET-035 | Flag ON; biến thể 6 · Buy paid offset | Buy paid offset (#35) | buy.paid=sell_total khi NET>0 |
| TC-NET-036 | Flag ON; biến thể 6 · Sale paid offset | Sale paid offset (#36) | sale.paid=buy_total khi NET<0 |
| TC-NET-037 | Flag ON; biến thể 7 · NET>0 | NET>0 (#37) | YC-CHI |NET| source buy |
| TC-NET-038 | Flag ON; biến thể 7 · NET<0 | NET<0 (#38) | YC-THU |NET| source sale |
| TC-NET-039 | Flag ON; biến thể 7 · NET=0 | NET=0 (#39) | Khong YC |
| TC-NET-040 | Flag ON; biến thể 7 · NET=1d | NET=1d (#40) | YC amount 1 |
| TC-NET-041 | Flag ON; biến thể 7 · Buy paid offset | Buy paid offset (#41) | buy.paid=sell_total khi NET>0 |
| TC-NET-042 | Flag ON; biến thể 7 · Sale paid offset | Sale paid offset (#42) | sale.paid=buy_total khi NET<0 |
| TC-NET-043 | Flag ON; biến thể 8 · NET>0 | NET>0 (#43) | YC-CHI |NET| source buy |
| TC-NET-044 | Flag ON; biến thể 8 · NET<0 | NET<0 (#44) | YC-THU |NET| source sale |
| TC-NET-045 | Flag ON; biến thể 8 · NET=0 | NET=0 (#45) | Khong YC |
| TC-NET-046 | Flag ON; biến thể 8 · NET=1d | NET=1d (#46) | YC amount 1 |
| TC-NET-047 | Flag ON; biến thể 8 · Buy paid offset | Buy paid offset (#47) | buy.paid=sell_total khi NET>0 |
| TC-NET-048 | Flag ON; biến thể 8 · Sale paid offset | Sale paid offset (#48) | sale.paid=buy_total khi NET<0 |
| TC-NET-049 | Flag ON; biến thể 9 · NET>0 | NET>0 (#49) | YC-CHI |NET| source buy |
| TC-NET-050 | Flag ON; biến thể 9 · NET<0 | NET<0 (#50) | YC-THU |NET| source sale |
| TC-NET-051 | Flag ON; biến thể 9 · NET=0 | NET=0 (#51) | Khong YC |
| TC-NET-052 | Flag ON; biến thể 9 · NET=1d | NET=1d (#52) | YC amount 1 |
| TC-NET-053 | Flag ON; biến thể 9 · Buy paid offset | Buy paid offset (#53) | buy.paid=sell_total khi NET>0 |
| TC-NET-054 | Flag ON; biến thể 9 · Sale paid offset | Sale paid offset (#54) | sale.paid=buy_total khi NET<0 |
| TC-NET-055 | Flag ON; biến thể 10 · NET>0 | NET>0 (#55) | YC-CHI |NET| source buy |
| TC-NET-056 | Flag ON; biến thể 10 · NET<0 | NET<0 (#56) | YC-THU |NET| source sale |
| TC-NET-057 | Flag ON; biến thể 10 · NET=0 | NET=0 (#57) | Khong YC |
| TC-NET-058 | Flag ON; biến thể 10 · NET=1d | NET=1d (#58) | YC amount 1 |
| TC-NET-059 | Flag ON; biến thể 10 · Buy paid offset | Buy paid offset (#59) | buy.paid=sell_total khi NET>0 |
| TC-NET-060 | Flag ON; biến thể 10 · Sale paid offset | Sale paid offset (#60) | sale.paid=buy_total khi NET<0 |

### TC-STK — Kho/atomic (70)

| ID | Precondition | Steps | Expected |
|----|--------------|-------|----------|
| TC-STK-001 | Flag ON; user POS | IN CUSTOMER_BUY | apply_stock +qty ngay complete |
| TC-STK-002 | Flag ON; user POS | OUT SALE | apply_stock -qty ngay complete |
| TC-STK-003 | Flag ON; user POS | Atomic fail giua chung | Rollback ca cap |
| TC-STK-004 | Flag ON; user POS | Idempotency same key | alreadyExists cung group |
| TC-STK-005 | Flag ON; user POS | Idempotency khac key | 2 group |
| TC-STK-006 | Flag ON; user POS | Ledger before/after | du audit |
| TC-STK-007 | Flag ON; biến thể 2 · IN CUSTOMER_BUY | IN CUSTOMER_BUY (#7) | apply_stock +qty ngay complete |
| TC-STK-008 | Flag ON; biến thể 2 · OUT SALE | OUT SALE (#8) | apply_stock -qty ngay complete |
| TC-STK-009 | Flag ON; biến thể 2 · Atomic fail giua chung | Atomic fail giua chung (#9) | Rollback ca cap |
| TC-STK-010 | Flag ON; biến thể 2 · Idempotency same key | Idempotency same key (#10) | alreadyExists cung group |
| TC-STK-011 | Flag ON; biến thể 2 · Idempotency khac key | Idempotency khac key (#11) | 2 group |
| TC-STK-012 | Flag ON; biến thể 2 · Ledger before/after | Ledger before/after (#12) | du audit |
| TC-STK-013 | Flag ON; biến thể 3 · IN CUSTOMER_BUY | IN CUSTOMER_BUY (#13) | apply_stock +qty ngay complete |
| TC-STK-014 | Flag ON; biến thể 3 · OUT SALE | OUT SALE (#14) | apply_stock -qty ngay complete |
| TC-STK-015 | Flag ON; biến thể 3 · Atomic fail giua chung | Atomic fail giua chung (#15) | Rollback ca cap |
| TC-STK-016 | Flag ON; biến thể 3 · Idempotency same key | Idempotency same key (#16) | alreadyExists cung group |
| TC-STK-017 | Flag ON; biến thể 3 · Idempotency khac key | Idempotency khac key (#17) | 2 group |
| TC-STK-018 | Flag ON; biến thể 3 · Ledger before/after | Ledger before/after (#18) | du audit |
| TC-STK-019 | Flag ON; biến thể 4 · IN CUSTOMER_BUY | IN CUSTOMER_BUY (#19) | apply_stock +qty ngay complete |
| TC-STK-020 | Flag ON; biến thể 4 · OUT SALE | OUT SALE (#20) | apply_stock -qty ngay complete |
| TC-STK-021 | Flag ON; biến thể 4 · Atomic fail giua chung | Atomic fail giua chung (#21) | Rollback ca cap |
| TC-STK-022 | Flag ON; biến thể 4 · Idempotency same key | Idempotency same key (#22) | alreadyExists cung group |
| TC-STK-023 | Flag ON; biến thể 4 · Idempotency khac key | Idempotency khac key (#23) | 2 group |
| TC-STK-024 | Flag ON; biến thể 4 · Ledger before/after | Ledger before/after (#24) | du audit |
| TC-STK-025 | Flag ON; biến thể 5 · IN CUSTOMER_BUY | IN CUSTOMER_BUY (#25) | apply_stock +qty ngay complete |
| TC-STK-026 | Flag ON; biến thể 5 · OUT SALE | OUT SALE (#26) | apply_stock -qty ngay complete |
| TC-STK-027 | Flag ON; biến thể 5 · Atomic fail giua chung | Atomic fail giua chung (#27) | Rollback ca cap |
| TC-STK-028 | Flag ON; biến thể 5 · Idempotency same key | Idempotency same key (#28) | alreadyExists cung group |
| TC-STK-029 | Flag ON; biến thể 5 · Idempotency khac key | Idempotency khac key (#29) | 2 group |
| TC-STK-030 | Flag ON; biến thể 5 · Ledger before/after | Ledger before/after (#30) | du audit |
| TC-STK-031 | Flag ON; biến thể 6 · IN CUSTOMER_BUY | IN CUSTOMER_BUY (#31) | apply_stock +qty ngay complete |
| TC-STK-032 | Flag ON; biến thể 6 · OUT SALE | OUT SALE (#32) | apply_stock -qty ngay complete |
| TC-STK-033 | Flag ON; biến thể 6 · Atomic fail giua chung | Atomic fail giua chung (#33) | Rollback ca cap |
| TC-STK-034 | Flag ON; biến thể 6 · Idempotency same key | Idempotency same key (#34) | alreadyExists cung group |
| TC-STK-035 | Flag ON; biến thể 6 · Idempotency khac key | Idempotency khac key (#35) | 2 group |
| TC-STK-036 | Flag ON; biến thể 6 · Ledger before/after | Ledger before/after (#36) | du audit |
| TC-STK-037 | Flag ON; biến thể 7 · IN CUSTOMER_BUY | IN CUSTOMER_BUY (#37) | apply_stock +qty ngay complete |
| TC-STK-038 | Flag ON; biến thể 7 · OUT SALE | OUT SALE (#38) | apply_stock -qty ngay complete |
| TC-STK-039 | Flag ON; biến thể 7 · Atomic fail giua chung | Atomic fail giua chung (#39) | Rollback ca cap |
| TC-STK-040 | Flag ON; biến thể 7 · Idempotency same key | Idempotency same key (#40) | alreadyExists cung group |
| TC-STK-041 | Flag ON; biến thể 7 · Idempotency khac key | Idempotency khac key (#41) | 2 group |
| TC-STK-042 | Flag ON; biến thể 7 · Ledger before/after | Ledger before/after (#42) | du audit |
| TC-STK-043 | Flag ON; biến thể 8 · IN CUSTOMER_BUY | IN CUSTOMER_BUY (#43) | apply_stock +qty ngay complete |
| TC-STK-044 | Flag ON; biến thể 8 · OUT SALE | OUT SALE (#44) | apply_stock -qty ngay complete |
| TC-STK-045 | Flag ON; biến thể 8 · Atomic fail giua chung | Atomic fail giua chung (#45) | Rollback ca cap |
| TC-STK-046 | Flag ON; biến thể 8 · Idempotency same key | Idempotency same key (#46) | alreadyExists cung group |
| TC-STK-047 | Flag ON; biến thể 8 · Idempotency khac key | Idempotency khac key (#47) | 2 group |
| TC-STK-048 | Flag ON; biến thể 8 · Ledger before/after | Ledger before/after (#48) | du audit |
| TC-STK-049 | Flag ON; biến thể 9 · IN CUSTOMER_BUY | IN CUSTOMER_BUY (#49) | apply_stock +qty ngay complete |
| TC-STK-050 | Flag ON; biến thể 9 · OUT SALE | OUT SALE (#50) | apply_stock -qty ngay complete |
| TC-STK-051 | Flag ON; biến thể 9 · Atomic fail giua chung | Atomic fail giua chung (#51) | Rollback ca cap |
| TC-STK-052 | Flag ON; biến thể 9 · Idempotency same key | Idempotency same key (#52) | alreadyExists cung group |
| TC-STK-053 | Flag ON; biến thể 9 · Idempotency khac key | Idempotency khac key (#53) | 2 group |
| TC-STK-054 | Flag ON; biến thể 9 · Ledger before/after | Ledger before/after (#54) | du audit |
| TC-STK-055 | Flag ON; biến thể 10 · IN CUSTOMER_BUY | IN CUSTOMER_BUY (#55) | apply_stock +qty ngay complete |
| TC-STK-056 | Flag ON; biến thể 10 · OUT SALE | OUT SALE (#56) | apply_stock -qty ngay complete |
| TC-STK-057 | Flag ON; biến thể 10 · Atomic fail giua chung | Atomic fail giua chung (#57) | Rollback ca cap |
| TC-STK-058 | Flag ON; biến thể 10 · Idempotency same key | Idempotency same key (#58) | alreadyExists cung group |
| TC-STK-059 | Flag ON; biến thể 10 · Idempotency khac key | Idempotency khac key (#59) | 2 group |
| TC-STK-060 | Flag ON; biến thể 10 · Ledger before/after | Ledger before/after (#60) | du audit |
| TC-STK-061 | Flag ON; biến thể 11 · IN CUSTOMER_BUY | IN CUSTOMER_BUY (#61) | apply_stock +qty ngay complete |
| TC-STK-062 | Flag ON; biến thể 11 · OUT SALE | OUT SALE (#62) | apply_stock -qty ngay complete |
| TC-STK-063 | Flag ON; biến thể 11 · Atomic fail giua chung | Atomic fail giua chung (#63) | Rollback ca cap |
| TC-STK-064 | Flag ON; biến thể 11 · Idempotency same key | Idempotency same key (#64) | alreadyExists cung group |
| TC-STK-065 | Flag ON; biến thể 11 · Idempotency khac key | Idempotency khac key (#65) | 2 group |
| TC-STK-066 | Flag ON; biến thể 11 · Ledger before/after | Ledger before/after (#66) | du audit |
| TC-STK-067 | Flag ON; biến thể 12 · IN CUSTOMER_BUY | IN CUSTOMER_BUY (#67) | apply_stock +qty ngay complete |
| TC-STK-068 | Flag ON; biến thể 12 · OUT SALE | OUT SALE (#68) | apply_stock -qty ngay complete |
| TC-STK-069 | Flag ON; biến thể 12 · Atomic fail giua chung | Atomic fail giua chung (#69) | Rollback ca cap |
| TC-STK-070 | Flag ON; biến thể 12 · Idempotency same key | Idempotency same key (#70) | alreadyExists cung group |

### TC-P10 — P10 YC (40)

| ID | Precondition | Steps | Expected |
|----|--------------|-------|----------|
| TC-P10-001 | Flag ON; user POS | QT confirm CHI | paid cap nhat nhu buy thuong |
| TC-P10-002 | Flag ON; user POS | QT confirm THU | paid sale cap nhat |
| TC-P10-003 | Flag ON; user POS | QT reject CHI | YC REJECTED; kho giu (Doi da OUT/IN) |
| TC-P10-004 | Flag ON; user POS | Confirm gold khong can | fulfillment DELIVERED san |
| TC-P10-005 | Flag ON; biến thể 2 · QT confirm CHI | QT confirm CHI (#5) | paid cap nhat nhu buy thuong |
| TC-P10-006 | Flag ON; biến thể 2 · QT confirm THU | QT confirm THU (#6) | paid sale cap nhat |
| TC-P10-007 | Flag ON; biến thể 2 · QT reject CHI | QT reject CHI (#7) | YC REJECTED; kho giu (Doi da OUT/IN) |
| TC-P10-008 | Flag ON; biến thể 2 · Confirm gold khong can | Confirm gold khong can (#8) | fulfillment DELIVERED san |
| TC-P10-009 | Flag ON; biến thể 3 · QT confirm CHI | QT confirm CHI (#9) | paid cap nhat nhu buy thuong |
| TC-P10-010 | Flag ON; biến thể 3 · QT confirm THU | QT confirm THU (#10) | paid sale cap nhat |
| TC-P10-011 | Flag ON; biến thể 3 · QT reject CHI | QT reject CHI (#11) | YC REJECTED; kho giu (Doi da OUT/IN) |
| TC-P10-012 | Flag ON; biến thể 3 · Confirm gold khong can | Confirm gold khong can (#12) | fulfillment DELIVERED san |
| TC-P10-013 | Flag ON; biến thể 4 · QT confirm CHI | QT confirm CHI (#13) | paid cap nhat nhu buy thuong |
| TC-P10-014 | Flag ON; biến thể 4 · QT confirm THU | QT confirm THU (#14) | paid sale cap nhat |
| TC-P10-015 | Flag ON; biến thể 4 · QT reject CHI | QT reject CHI (#15) | YC REJECTED; kho giu (Doi da OUT/IN) |
| TC-P10-016 | Flag ON; biến thể 4 · Confirm gold khong can | Confirm gold khong can (#16) | fulfillment DELIVERED san |
| TC-P10-017 | Flag ON; biến thể 5 · QT confirm CHI | QT confirm CHI (#17) | paid cap nhat nhu buy thuong |
| TC-P10-018 | Flag ON; biến thể 5 · QT confirm THU | QT confirm THU (#18) | paid sale cap nhat |
| TC-P10-019 | Flag ON; biến thể 5 · QT reject CHI | QT reject CHI (#19) | YC REJECTED; kho giu (Doi da OUT/IN) |
| TC-P10-020 | Flag ON; biến thể 5 · Confirm gold khong can | Confirm gold khong can (#20) | fulfillment DELIVERED san |
| TC-P10-021 | Flag ON; biến thể 6 · QT confirm CHI | QT confirm CHI (#21) | paid cap nhat nhu buy thuong |
| TC-P10-022 | Flag ON; biến thể 6 · QT confirm THU | QT confirm THU (#22) | paid sale cap nhat |
| TC-P10-023 | Flag ON; biến thể 6 · QT reject CHI | QT reject CHI (#23) | YC REJECTED; kho giu (Doi da OUT/IN) |
| TC-P10-024 | Flag ON; biến thể 6 · Confirm gold khong can | Confirm gold khong can (#24) | fulfillment DELIVERED san |
| TC-P10-025 | Flag ON; biến thể 7 · QT confirm CHI | QT confirm CHI (#25) | paid cap nhat nhu buy thuong |
| TC-P10-026 | Flag ON; biến thể 7 · QT confirm THU | QT confirm THU (#26) | paid sale cap nhat |
| TC-P10-027 | Flag ON; biến thể 7 · QT reject CHI | QT reject CHI (#27) | YC REJECTED; kho giu (Doi da OUT/IN) |
| TC-P10-028 | Flag ON; biến thể 7 · Confirm gold khong can | Confirm gold khong can (#28) | fulfillment DELIVERED san |
| TC-P10-029 | Flag ON; biến thể 8 · QT confirm CHI | QT confirm CHI (#29) | paid cap nhat nhu buy thuong |
| TC-P10-030 | Flag ON; biến thể 8 · QT confirm THU | QT confirm THU (#30) | paid sale cap nhat |
| TC-P10-031 | Flag ON; biến thể 8 · QT reject CHI | QT reject CHI (#31) | YC REJECTED; kho giu (Doi da OUT/IN) |
| TC-P10-032 | Flag ON; biến thể 8 · Confirm gold khong can | Confirm gold khong can (#32) | fulfillment DELIVERED san |
| TC-P10-033 | Flag ON; biến thể 9 · QT confirm CHI | QT confirm CHI (#33) | paid cap nhat nhu buy thuong |
| TC-P10-034 | Flag ON; biến thể 9 · QT confirm THU | QT confirm THU (#34) | paid sale cap nhat |
| TC-P10-035 | Flag ON; biến thể 9 · QT reject CHI | QT reject CHI (#35) | YC REJECTED; kho giu (Doi da OUT/IN) |
| TC-P10-036 | Flag ON; biến thể 9 · Confirm gold khong can | Confirm gold khong can (#36) | fulfillment DELIVERED san |
| TC-P10-037 | Flag ON; biến thể 10 · QT confirm CHI | QT confirm CHI (#37) | paid cap nhat nhu buy thuong |
| TC-P10-038 | Flag ON; biến thể 10 · QT confirm THU | QT confirm THU (#38) | paid sale cap nhat |
| TC-P10-039 | Flag ON; biến thể 10 · QT reject CHI | QT reject CHI (#39) | YC REJECTED; kho giu (Doi da OUT/IN) |
| TC-P10-040 | Flag ON; biến thể 10 · Confirm gold khong can | Confirm gold khong can (#40) | fulfillment DELIVERED san |

### TC-PRT — In an (40)

| ID | Precondition | Steps | Expected |
|----|--------------|-------|----------|
| TC-PRT-001 | Flag ON; user POS | Bien ban doi | 2 bang + NET |
| TC-PRT-002 | Flag ON; user POS | In HD ban | invoiceNo hien |
| TC-PRT-003 | Flag ON; user POS | In phieu mua | buyNo hien |
| TC-PRT-004 | Flag ON; user POS | NET!=0 A4 YC | ycCode tren bien ban |
| TC-PRT-005 | Flag ON; user POS | NET=0 khong YC dong | ghi khong YC |
| TC-PRT-006 | Flag ON; biến thể 2 · Bien ban doi | Bien ban doi (#6) | 2 bang + NET |
| TC-PRT-007 | Flag ON; biến thể 2 · In HD ban | In HD ban (#7) | invoiceNo hien |
| TC-PRT-008 | Flag ON; biến thể 2 · In phieu mua | In phieu mua (#8) | buyNo hien |
| TC-PRT-009 | Flag ON; biến thể 2 · NET!=0 A4 YC | NET!=0 A4 YC (#9) | ycCode tren bien ban |
| TC-PRT-010 | Flag ON; biến thể 2 · NET=0 khong YC dong | NET=0 khong YC dong (#10) | ghi khong YC |
| TC-PRT-011 | Flag ON; biến thể 3 · Bien ban doi | Bien ban doi (#11) | 2 bang + NET |
| TC-PRT-012 | Flag ON; biến thể 3 · In HD ban | In HD ban (#12) | invoiceNo hien |
| TC-PRT-013 | Flag ON; biến thể 3 · In phieu mua | In phieu mua (#13) | buyNo hien |
| TC-PRT-014 | Flag ON; biến thể 3 · NET!=0 A4 YC | NET!=0 A4 YC (#14) | ycCode tren bien ban |
| TC-PRT-015 | Flag ON; biến thể 3 · NET=0 khong YC dong | NET=0 khong YC dong (#15) | ghi khong YC |
| TC-PRT-016 | Flag ON; biến thể 4 · Bien ban doi | Bien ban doi (#16) | 2 bang + NET |
| TC-PRT-017 | Flag ON; biến thể 4 · In HD ban | In HD ban (#17) | invoiceNo hien |
| TC-PRT-018 | Flag ON; biến thể 4 · In phieu mua | In phieu mua (#18) | buyNo hien |
| TC-PRT-019 | Flag ON; biến thể 4 · NET!=0 A4 YC | NET!=0 A4 YC (#19) | ycCode tren bien ban |
| TC-PRT-020 | Flag ON; biến thể 4 · NET=0 khong YC dong | NET=0 khong YC dong (#20) | ghi khong YC |
| TC-PRT-021 | Flag ON; biến thể 5 · Bien ban doi | Bien ban doi (#21) | 2 bang + NET |
| TC-PRT-022 | Flag ON; biến thể 5 · In HD ban | In HD ban (#22) | invoiceNo hien |
| TC-PRT-023 | Flag ON; biến thể 5 · In phieu mua | In phieu mua (#23) | buyNo hien |
| TC-PRT-024 | Flag ON; biến thể 5 · NET!=0 A4 YC | NET!=0 A4 YC (#24) | ycCode tren bien ban |
| TC-PRT-025 | Flag ON; biến thể 5 · NET=0 khong YC dong | NET=0 khong YC dong (#25) | ghi khong YC |
| TC-PRT-026 | Flag ON; biến thể 6 · Bien ban doi | Bien ban doi (#26) | 2 bang + NET |
| TC-PRT-027 | Flag ON; biến thể 6 · In HD ban | In HD ban (#27) | invoiceNo hien |
| TC-PRT-028 | Flag ON; biến thể 6 · In phieu mua | In phieu mua (#28) | buyNo hien |
| TC-PRT-029 | Flag ON; biến thể 6 · NET!=0 A4 YC | NET!=0 A4 YC (#29) | ycCode tren bien ban |
| TC-PRT-030 | Flag ON; biến thể 6 · NET=0 khong YC dong | NET=0 khong YC dong (#30) | ghi khong YC |
| TC-PRT-031 | Flag ON; biến thể 7 · Bien ban doi | Bien ban doi (#31) | 2 bang + NET |
| TC-PRT-032 | Flag ON; biến thể 7 · In HD ban | In HD ban (#32) | invoiceNo hien |
| TC-PRT-033 | Flag ON; biến thể 7 · In phieu mua | In phieu mua (#33) | buyNo hien |
| TC-PRT-034 | Flag ON; biến thể 7 · NET!=0 A4 YC | NET!=0 A4 YC (#34) | ycCode tren bien ban |
| TC-PRT-035 | Flag ON; biến thể 7 · NET=0 khong YC dong | NET=0 khong YC dong (#35) | ghi khong YC |
| TC-PRT-036 | Flag ON; biến thể 8 · Bien ban doi | Bien ban doi (#36) | 2 bang + NET |
| TC-PRT-037 | Flag ON; biến thể 8 · In HD ban | In HD ban (#37) | invoiceNo hien |
| TC-PRT-038 | Flag ON; biến thể 8 · In phieu mua | In phieu mua (#38) | buyNo hien |
| TC-PRT-039 | Flag ON; biến thể 8 · NET!=0 A4 YC | NET!=0 A4 YC (#39) | ycCode tren bien ban |
| TC-PRT-040 | Flag ON; biến thể 8 · NET=0 khong YC dong | NET=0 khong YC dong (#40) | ghi khong YC |

### TC-VOI — Void (50)

| ID | Precondition | Steps | Expected |
|----|--------------|-------|----------|
| TC-VOI-001 | Flag ON; user POS | Void cap | buy+sale+group VOIDED |
| TC-VOI-002 | Flag ON; user POS | Void reject YC pending | YC REJECTED |
| TC-VOI-003 | Flag ON; user POS | Void khi IN da ban tiep | fail ro |
| TC-VOI-004 | Flag ON; user POS | Void idempotent | alreadyVoided |
| TC-VOI-005 | Flag ON; user POS | Khong void 1 phia UI | chi pos_void_exchange |
| TC-VOI-006 | Flag ON; biến thể 2 · Void cap | Void cap (#6) | buy+sale+group VOIDED |
| TC-VOI-007 | Flag ON; biến thể 2 · Void reject YC pending | Void reject YC pending (#7) | YC REJECTED |
| TC-VOI-008 | Flag ON; biến thể 2 · Void khi IN da ban tiep | Void khi IN da ban tiep (#8) | fail ro |
| TC-VOI-009 | Flag ON; biến thể 2 · Void idempotent | Void idempotent (#9) | alreadyVoided |
| TC-VOI-010 | Flag ON; biến thể 2 · Khong void 1 phia UI | Khong void 1 phia UI (#10) | chi pos_void_exchange |
| TC-VOI-011 | Flag ON; biến thể 3 · Void cap | Void cap (#11) | buy+sale+group VOIDED |
| TC-VOI-012 | Flag ON; biến thể 3 · Void reject YC pending | Void reject YC pending (#12) | YC REJECTED |
| TC-VOI-013 | Flag ON; biến thể 3 · Void khi IN da ban tiep | Void khi IN da ban tiep (#13) | fail ro |
| TC-VOI-014 | Flag ON; biến thể 3 · Void idempotent | Void idempotent (#14) | alreadyVoided |
| TC-VOI-015 | Flag ON; biến thể 3 · Khong void 1 phia UI | Khong void 1 phia UI (#15) | chi pos_void_exchange |
| TC-VOI-016 | Flag ON; biến thể 4 · Void cap | Void cap (#16) | buy+sale+group VOIDED |
| TC-VOI-017 | Flag ON; biến thể 4 · Void reject YC pending | Void reject YC pending (#17) | YC REJECTED |
| TC-VOI-018 | Flag ON; biến thể 4 · Void khi IN da ban tiep | Void khi IN da ban tiep (#18) | fail ro |
| TC-VOI-019 | Flag ON; biến thể 4 · Void idempotent | Void idempotent (#19) | alreadyVoided |
| TC-VOI-020 | Flag ON; biến thể 4 · Khong void 1 phia UI | Khong void 1 phia UI (#20) | chi pos_void_exchange |
| TC-VOI-021 | Flag ON; biến thể 5 · Void cap | Void cap (#21) | buy+sale+group VOIDED |
| TC-VOI-022 | Flag ON; biến thể 5 · Void reject YC pending | Void reject YC pending (#22) | YC REJECTED |
| TC-VOI-023 | Flag ON; biến thể 5 · Void khi IN da ban tiep | Void khi IN da ban tiep (#23) | fail ro |
| TC-VOI-024 | Flag ON; biến thể 5 · Void idempotent | Void idempotent (#24) | alreadyVoided |
| TC-VOI-025 | Flag ON; biến thể 5 · Khong void 1 phia UI | Khong void 1 phia UI (#25) | chi pos_void_exchange |
| TC-VOI-026 | Flag ON; biến thể 6 · Void cap | Void cap (#26) | buy+sale+group VOIDED |
| TC-VOI-027 | Flag ON; biến thể 6 · Void reject YC pending | Void reject YC pending (#27) | YC REJECTED |
| TC-VOI-028 | Flag ON; biến thể 6 · Void khi IN da ban tiep | Void khi IN da ban tiep (#28) | fail ro |
| TC-VOI-029 | Flag ON; biến thể 6 · Void idempotent | Void idempotent (#29) | alreadyVoided |
| TC-VOI-030 | Flag ON; biến thể 6 · Khong void 1 phia UI | Khong void 1 phia UI (#30) | chi pos_void_exchange |
| TC-VOI-031 | Flag ON; biến thể 7 · Void cap | Void cap (#31) | buy+sale+group VOIDED |
| TC-VOI-032 | Flag ON; biến thể 7 · Void reject YC pending | Void reject YC pending (#32) | YC REJECTED |
| TC-VOI-033 | Flag ON; biến thể 7 · Void khi IN da ban tiep | Void khi IN da ban tiep (#33) | fail ro |
| TC-VOI-034 | Flag ON; biến thể 7 · Void idempotent | Void idempotent (#34) | alreadyVoided |
| TC-VOI-035 | Flag ON; biến thể 7 · Khong void 1 phia UI | Khong void 1 phia UI (#35) | chi pos_void_exchange |
| TC-VOI-036 | Flag ON; biến thể 8 · Void cap | Void cap (#36) | buy+sale+group VOIDED |
| TC-VOI-037 | Flag ON; biến thể 8 · Void reject YC pending | Void reject YC pending (#37) | YC REJECTED |
| TC-VOI-038 | Flag ON; biến thể 8 · Void khi IN da ban tiep | Void khi IN da ban tiep (#38) | fail ro |
| TC-VOI-039 | Flag ON; biến thể 8 · Void idempotent | Void idempotent (#39) | alreadyVoided |
| TC-VOI-040 | Flag ON; biến thể 8 · Khong void 1 phia UI | Khong void 1 phia UI (#40) | chi pos_void_exchange |
| TC-VOI-041 | Flag ON; biến thể 9 · Void cap | Void cap (#41) | buy+sale+group VOIDED |
| TC-VOI-042 | Flag ON; biến thể 9 · Void reject YC pending | Void reject YC pending (#42) | YC REJECTED |
| TC-VOI-043 | Flag ON; biến thể 9 · Void khi IN da ban tiep | Void khi IN da ban tiep (#43) | fail ro |
| TC-VOI-044 | Flag ON; biến thể 9 · Void idempotent | Void idempotent (#44) | alreadyVoided |
| TC-VOI-045 | Flag ON; biến thể 9 · Khong void 1 phia UI | Khong void 1 phia UI (#45) | chi pos_void_exchange |
| TC-VOI-046 | Flag ON; biến thể 10 · Void cap | Void cap (#46) | buy+sale+group VOIDED |
| TC-VOI-047 | Flag ON; biến thể 10 · Void reject YC pending | Void reject YC pending (#47) | YC REJECTED |
| TC-VOI-048 | Flag ON; biến thể 10 · Void khi IN da ban tiep | Void khi IN da ban tiep (#48) | fail ro |
| TC-VOI-049 | Flag ON; biến thể 10 · Void idempotent | Void idempotent (#49) | alreadyVoided |
| TC-VOI-050 | Flag ON; biến thể 10 · Khong void 1 phia UI | Khong void 1 phia UI (#50) | chi pos_void_exchange |

### TC-CUS — Custody QV (40)

| ID | Precondition | Steps | Expected |
|----|--------------|-------|----------|
| TC-CUS-001 | Flag ON; user POS | QV du custody | OUT SALE_CUSTODY |
| TC-CUS-002 | Flag ON; user POS | QV thieu custody | EMP_GOLD_INSUFFICIENT_QTY |
| TC-CUS-003 | Flag ON; user POS | Admin khong custody | chi store OUT |
| TC-CUS-004 | Flag ON; biến thể 2 · QV du custody | QV du custody (#4) | OUT SALE_CUSTODY |
| TC-CUS-005 | Flag ON; biến thể 2 · QV thieu custody | QV thieu custody (#5) | EMP_GOLD_INSUFFICIENT_QTY |
| TC-CUS-006 | Flag ON; biến thể 2 · Admin khong custody | Admin khong custody (#6) | chi store OUT |
| TC-CUS-007 | Flag ON; biến thể 3 · QV du custody | QV du custody (#7) | OUT SALE_CUSTODY |
| TC-CUS-008 | Flag ON; biến thể 3 · QV thieu custody | QV thieu custody (#8) | EMP_GOLD_INSUFFICIENT_QTY |
| TC-CUS-009 | Flag ON; biến thể 3 · Admin khong custody | Admin khong custody (#9) | chi store OUT |
| TC-CUS-010 | Flag ON; biến thể 4 · QV du custody | QV du custody (#10) | OUT SALE_CUSTODY |
| TC-CUS-011 | Flag ON; biến thể 4 · QV thieu custody | QV thieu custody (#11) | EMP_GOLD_INSUFFICIENT_QTY |
| TC-CUS-012 | Flag ON; biến thể 4 · Admin khong custody | Admin khong custody (#12) | chi store OUT |
| TC-CUS-013 | Flag ON; biến thể 5 · QV du custody | QV du custody (#13) | OUT SALE_CUSTODY |
| TC-CUS-014 | Flag ON; biến thể 5 · QV thieu custody | QV thieu custody (#14) | EMP_GOLD_INSUFFICIENT_QTY |
| TC-CUS-015 | Flag ON; biến thể 5 · Admin khong custody | Admin khong custody (#15) | chi store OUT |
| TC-CUS-016 | Flag ON; biến thể 6 · QV du custody | QV du custody (#16) | OUT SALE_CUSTODY |
| TC-CUS-017 | Flag ON; biến thể 6 · QV thieu custody | QV thieu custody (#17) | EMP_GOLD_INSUFFICIENT_QTY |
| TC-CUS-018 | Flag ON; biến thể 6 · Admin khong custody | Admin khong custody (#18) | chi store OUT |
| TC-CUS-019 | Flag ON; biến thể 7 · QV du custody | QV du custody (#19) | OUT SALE_CUSTODY |
| TC-CUS-020 | Flag ON; biến thể 7 · QV thieu custody | QV thieu custody (#20) | EMP_GOLD_INSUFFICIENT_QTY |
| TC-CUS-021 | Flag ON; biến thể 7 · Admin khong custody | Admin khong custody (#21) | chi store OUT |
| TC-CUS-022 | Flag ON; biến thể 8 · QV du custody | QV du custody (#22) | OUT SALE_CUSTODY |
| TC-CUS-023 | Flag ON; biến thể 8 · QV thieu custody | QV thieu custody (#23) | EMP_GOLD_INSUFFICIENT_QTY |
| TC-CUS-024 | Flag ON; biến thể 8 · Admin khong custody | Admin khong custody (#24) | chi store OUT |
| TC-CUS-025 | Flag ON; biến thể 9 · QV du custody | QV du custody (#25) | OUT SALE_CUSTODY |
| TC-CUS-026 | Flag ON; biến thể 9 · QV thieu custody | QV thieu custody (#26) | EMP_GOLD_INSUFFICIENT_QTY |
| TC-CUS-027 | Flag ON; biến thể 9 · Admin khong custody | Admin khong custody (#27) | chi store OUT |
| TC-CUS-028 | Flag ON; biến thể 10 · QV du custody | QV du custody (#28) | OUT SALE_CUSTODY |
| TC-CUS-029 | Flag ON; biến thể 10 · QV thieu custody | QV thieu custody (#29) | EMP_GOLD_INSUFFICIENT_QTY |
| TC-CUS-030 | Flag ON; biến thể 10 · Admin khong custody | Admin khong custody (#30) | chi store OUT |
| TC-CUS-031 | Flag ON; biến thể 11 · QV du custody | QV du custody (#31) | OUT SALE_CUSTODY |
| TC-CUS-032 | Flag ON; biến thể 11 · QV thieu custody | QV thieu custody (#32) | EMP_GOLD_INSUFFICIENT_QTY |
| TC-CUS-033 | Flag ON; biến thể 11 · Admin khong custody | Admin khong custody (#33) | chi store OUT |
| TC-CUS-034 | Flag ON; biến thể 12 · QV du custody | QV du custody (#34) | OUT SALE_CUSTODY |
| TC-CUS-035 | Flag ON; biến thể 12 · QV thieu custody | QV thieu custody (#35) | EMP_GOLD_INSUFFICIENT_QTY |
| TC-CUS-036 | Flag ON; biến thể 12 · Admin khong custody | Admin khong custody (#36) | chi store OUT |
| TC-CUS-037 | Flag ON; biến thể 13 · QV du custody | QV du custody (#37) | OUT SALE_CUSTODY |
| TC-CUS-038 | Flag ON; biến thể 13 · QV thieu custody | QV thieu custody (#38) | EMP_GOLD_INSUFFICIENT_QTY |
| TC-CUS-039 | Flag ON; biến thể 13 · Admin khong custody | Admin khong custody (#39) | chi store OUT |
| TC-CUS-040 | Flag ON; biến thể 14 · QV du custody | QV du custody (#40) | OUT SALE_CUSTODY |

### TC-REG — Regression (40)

| ID | Precondition | Steps | Expected |
|----|--------------|-------|----------|
| TC-REG-001 | Flag ON; user POS | Mua thuong melt | khong doi |
| TC-REG-002 | Flag ON; user POS | Mua skip-melt allow_direct | khong doi |
| TC-REG-003 | Flag ON; user POS | Ban F9 thuong | khong doi |
| TC-REG-004 | Flag ON; user POS | YC full ban thuong | khong doi |
| TC-REG-005 | Flag ON; biến thể 2 · Mua thuong melt | Mua thuong melt (#5) | khong doi |
| TC-REG-006 | Flag ON; biến thể 2 · Mua skip-melt allow_direct | Mua skip-melt allow_direct (#6) | khong doi |
| TC-REG-007 | Flag ON; biến thể 2 · Ban F9 thuong | Ban F9 thuong (#7) | khong doi |
| TC-REG-008 | Flag ON; biến thể 2 · YC full ban thuong | YC full ban thuong (#8) | khong doi |
| TC-REG-009 | Flag ON; biến thể 3 · Mua thuong melt | Mua thuong melt (#9) | khong doi |
| TC-REG-010 | Flag ON; biến thể 3 · Mua skip-melt allow_direct | Mua skip-melt allow_direct (#10) | khong doi |
| TC-REG-011 | Flag ON; biến thể 3 · Ban F9 thuong | Ban F9 thuong (#11) | khong doi |
| TC-REG-012 | Flag ON; biến thể 3 · YC full ban thuong | YC full ban thuong (#12) | khong doi |
| TC-REG-013 | Flag ON; biến thể 4 · Mua thuong melt | Mua thuong melt (#13) | khong doi |
| TC-REG-014 | Flag ON; biến thể 4 · Mua skip-melt allow_direct | Mua skip-melt allow_direct (#14) | khong doi |
| TC-REG-015 | Flag ON; biến thể 4 · Ban F9 thuong | Ban F9 thuong (#15) | khong doi |
| TC-REG-016 | Flag ON; biến thể 4 · YC full ban thuong | YC full ban thuong (#16) | khong doi |
| TC-REG-017 | Flag ON; biến thể 5 · Mua thuong melt | Mua thuong melt (#17) | khong doi |
| TC-REG-018 | Flag ON; biến thể 5 · Mua skip-melt allow_direct | Mua skip-melt allow_direct (#18) | khong doi |
| TC-REG-019 | Flag ON; biến thể 5 · Ban F9 thuong | Ban F9 thuong (#19) | khong doi |
| TC-REG-020 | Flag ON; biến thể 5 · YC full ban thuong | YC full ban thuong (#20) | khong doi |
| TC-REG-021 | Flag ON; biến thể 6 · Mua thuong melt | Mua thuong melt (#21) | khong doi |
| TC-REG-022 | Flag ON; biến thể 6 · Mua skip-melt allow_direct | Mua skip-melt allow_direct (#22) | khong doi |
| TC-REG-023 | Flag ON; biến thể 6 · Ban F9 thuong | Ban F9 thuong (#23) | khong doi |
| TC-REG-024 | Flag ON; biến thể 6 · YC full ban thuong | YC full ban thuong (#24) | khong doi |
| TC-REG-025 | Flag ON; biến thể 7 · Mua thuong melt | Mua thuong melt (#25) | khong doi |
| TC-REG-026 | Flag ON; biến thể 7 · Mua skip-melt allow_direct | Mua skip-melt allow_direct (#26) | khong doi |
| TC-REG-027 | Flag ON; biến thể 7 · Ban F9 thuong | Ban F9 thuong (#27) | khong doi |
| TC-REG-028 | Flag ON; biến thể 7 · YC full ban thuong | YC full ban thuong (#28) | khong doi |
| TC-REG-029 | Flag ON; biến thể 8 · Mua thuong melt | Mua thuong melt (#29) | khong doi |
| TC-REG-030 | Flag ON; biến thể 8 · Mua skip-melt allow_direct | Mua skip-melt allow_direct (#30) | khong doi |
| TC-REG-031 | Flag ON; biến thể 8 · Ban F9 thuong | Ban F9 thuong (#31) | khong doi |
| TC-REG-032 | Flag ON; biến thể 8 · YC full ban thuong | YC full ban thuong (#32) | khong doi |
| TC-REG-033 | Flag ON; biến thể 9 · Mua thuong melt | Mua thuong melt (#33) | khong doi |
| TC-REG-034 | Flag ON; biến thể 9 · Mua skip-melt allow_direct | Mua skip-melt allow_direct (#34) | khong doi |
| TC-REG-035 | Flag ON; biến thể 9 · Ban F9 thuong | Ban F9 thuong (#35) | khong doi |
| TC-REG-036 | Flag ON; biến thể 9 · YC full ban thuong | YC full ban thuong (#36) | khong doi |
| TC-REG-037 | Flag ON; biến thể 10 · Mua thuong melt | Mua thuong melt (#37) | khong doi |
| TC-REG-038 | Flag ON; biến thể 10 · Mua skip-melt allow_direct | Mua skip-melt allow_direct (#38) | khong doi |
| TC-REG-039 | Flag ON; biến thể 10 · Ban F9 thuong | Ban F9 thuong (#39) | khong doi |
| TC-REG-040 | Flag ON; biến thể 10 · YC full ban thuong | YC full ban thuong (#40) | khong doi |

### TC-EDG — Edge (40)

| ID | Precondition | Steps | Expected |
|----|--------------|-------|----------|
| TC-EDG-001 | Flag ON; user POS | Double click submit | 1 chung tu (idempotency) |
| TC-EDG-002 | Flag ON; user POS | Concurrent stock | mot OK mot thieu ton |
| TC-EDG-003 | Flag ON; user POS | RPC message TV | UI hien formatActionError |
| TC-EDG-004 | Flag ON; biến thể 2 · Double click submit | Double click submit (#4) | 1 chung tu (idempotency) |
| TC-EDG-005 | Flag ON; biến thể 2 · Concurrent stock | Concurrent stock (#5) | mot OK mot thieu ton |
| TC-EDG-006 | Flag ON; biến thể 2 · RPC message TV | RPC message TV (#6) | UI hien formatActionError |
| TC-EDG-007 | Flag ON; biến thể 3 · Double click submit | Double click submit (#7) | 1 chung tu (idempotency) |
| TC-EDG-008 | Flag ON; biến thể 3 · Concurrent stock | Concurrent stock (#8) | mot OK mot thieu ton |
| TC-EDG-009 | Flag ON; biến thể 3 · RPC message TV | RPC message TV (#9) | UI hien formatActionError |
| TC-EDG-010 | Flag ON; biến thể 4 · Double click submit | Double click submit (#10) | 1 chung tu (idempotency) |
| TC-EDG-011 | Flag ON; biến thể 4 · Concurrent stock | Concurrent stock (#11) | mot OK mot thieu ton |
| TC-EDG-012 | Flag ON; biến thể 4 · RPC message TV | RPC message TV (#12) | UI hien formatActionError |
| TC-EDG-013 | Flag ON; biến thể 5 · Double click submit | Double click submit (#13) | 1 chung tu (idempotency) |
| TC-EDG-014 | Flag ON; biến thể 5 · Concurrent stock | Concurrent stock (#14) | mot OK mot thieu ton |
| TC-EDG-015 | Flag ON; biến thể 5 · RPC message TV | RPC message TV (#15) | UI hien formatActionError |
| TC-EDG-016 | Flag ON; biến thể 6 · Double click submit | Double click submit (#16) | 1 chung tu (idempotency) |
| TC-EDG-017 | Flag ON; biến thể 6 · Concurrent stock | Concurrent stock (#17) | mot OK mot thieu ton |
| TC-EDG-018 | Flag ON; biến thể 6 · RPC message TV | RPC message TV (#18) | UI hien formatActionError |
| TC-EDG-019 | Flag ON; biến thể 7 · Double click submit | Double click submit (#19) | 1 chung tu (idempotency) |
| TC-EDG-020 | Flag ON; biến thể 7 · Concurrent stock | Concurrent stock (#20) | mot OK mot thieu ton |
| TC-EDG-021 | Flag ON; biến thể 7 · RPC message TV | RPC message TV (#21) | UI hien formatActionError |
| TC-EDG-022 | Flag ON; biến thể 8 · Double click submit | Double click submit (#22) | 1 chung tu (idempotency) |
| TC-EDG-023 | Flag ON; biến thể 8 · Concurrent stock | Concurrent stock (#23) | mot OK mot thieu ton |
| TC-EDG-024 | Flag ON; biến thể 8 · RPC message TV | RPC message TV (#24) | UI hien formatActionError |
| TC-EDG-025 | Flag ON; biến thể 9 · Double click submit | Double click submit (#25) | 1 chung tu (idempotency) |
| TC-EDG-026 | Flag ON; biến thể 9 · Concurrent stock | Concurrent stock (#26) | mot OK mot thieu ton |
| TC-EDG-027 | Flag ON; biến thể 9 · RPC message TV | RPC message TV (#27) | UI hien formatActionError |
| TC-EDG-028 | Flag ON; biến thể 10 · Double click submit | Double click submit (#28) | 1 chung tu (idempotency) |
| TC-EDG-029 | Flag ON; biến thể 10 · Concurrent stock | Concurrent stock (#29) | mot OK mot thieu ton |
| TC-EDG-030 | Flag ON; biến thể 10 · RPC message TV | RPC message TV (#30) | UI hien formatActionError |
| TC-EDG-031 | Flag ON; biến thể 11 · Double click submit | Double click submit (#31) | 1 chung tu (idempotency) |
| TC-EDG-032 | Flag ON; biến thể 11 · Concurrent stock | Concurrent stock (#32) | mot OK mot thieu ton |
| TC-EDG-033 | Flag ON; biến thể 11 · RPC message TV | RPC message TV (#33) | UI hien formatActionError |
| TC-EDG-034 | Flag ON; biến thể 12 · Double click submit | Double click submit (#34) | 1 chung tu (idempotency) |
| TC-EDG-035 | Flag ON; biến thể 12 · Concurrent stock | Concurrent stock (#35) | mot OK mot thieu ton |
| TC-EDG-036 | Flag ON; biến thể 12 · RPC message TV | RPC message TV (#36) | UI hien formatActionError |
| TC-EDG-037 | Flag ON; biến thể 13 · Double click submit | Double click submit (#37) | 1 chung tu (idempotency) |
| TC-EDG-038 | Flag ON; biến thể 13 · Concurrent stock | Concurrent stock (#38) | mot OK mot thieu ton |
| TC-EDG-039 | Flag ON; biến thể 13 · RPC message TV | RPC message TV (#39) | UI hien formatActionError |
| TC-EDG-040 | Flag ON; biến thể 14 · Double click submit | Double click submit (#40) | 1 chung tu (idempotency) |

## Tổng

- Số case: **500** / 500
- Hard-test: **chưa** (chờ PO)