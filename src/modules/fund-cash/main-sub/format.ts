// START - Cursor - P23 - 25/12/2026
import { formatDongDigits } from "@/shared/lib/money";

const TZ = "Asia/Ho_Chi_Minh";

function parts(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const p = new Intl.DateTimeFormat("vi-VN", {
    timeZone: TZ,
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return { hh: get("hour"), mm: get("minute"), dd: get("day"), mo: get("month"), yyyy: get("year") };
}

/** 14:05 24/12/2026 */
export function formatWhen(iso: string | null | undefined): string {
  if (!iso) return "";
  const x = parts(iso);
  if (!x) return String(iso);
  return `${x.hh}:${x.mm} ${x.dd}/${x.mo}/${x.yyyy}`;
}

/** "giờ 14:05 ngày 24 tháng 12 năm 2026" */
export function formatSessionClock(iso: string): string {
  const x = parts(iso);
  if (!x) return iso;
  return `giờ ${x.hh}:${x.mm} ngày ${Number(x.dd)} tháng ${Number(x.mo)} năm ${x.yyyy}`;
}

/** +50.000 / -50.000 */
export function formatSignedDong(amount: number): string {
  if (amount > 0) return `+${formatDongDigits(amount)}`;
  return formatDongDigits(amount);
}

export function discrepancyNoteText(d: {
  sessionOpenedAt: string;
  diffCashDong: number;
  diffBankDong: number;
}): string {
  const bits: string[] = [];
  if (d.diffCashDong !== 0) bits.push(`tiền mặt là ${formatSignedDong(d.diffCashDong)} VND`);
  if (d.diffBankDong !== 0) bits.push(`ngân hàng là ${formatSignedDong(d.diffBankDong)} VND`);
  return `Phiên đăng nhập ${formatSessionClock(d.sessionOpenedAt)} đang lệch số ${bits.join(", ")}`;
}

export const TXN_LABEL: Record<string, string> = {
  SALE_PAYMENT: "Thu bán hàng",
  RECEIVABLE_COLLECTION: "Thu công nợ",
  PURCHASE_PAYMENT: "Chi mua hàng",
  PAYABLE_PAYMENT: "Trả công nợ",
  TRANSFER: "Chuyển quỹ",
  SALE_VOID_REFUND: "Hoàn tiền hủy hóa đơn",
  PURCHASE_VOID_RECLAIM: "Thu hồi hủy phiếu mua",
  OTHER_INCOME: "Thu khác",
  OTHER_EXPENSE: "Chi khác",
};

export function txnLabel(code: string): string {
  return TXN_LABEL[code] ?? code;
}

export const CLOSE_REASON_LABEL: Record<string, string> = {
  logout: "Đăng xuất",
  relogin: "Đăng nhập lại",
  auth_session_ended: "Hết phiên đăng nhập",
  auto_end_of_day: "Hết giờ làm",
  main_closed: "Quỹ chính đóng phiên",
  shift_close: "Đóng ca", // ECO0692_ANHNT - P26 - 28/12/2026
};

export function todayIsoDate(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
}
// END - Cursor - P23 - 25/12/2026
