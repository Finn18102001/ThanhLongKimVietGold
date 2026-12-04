/** P12 §8.3 HL normalize from Excel shorthand (before DB write). Không nhận dạng %. */

export function normalizeExcelGoldAge(raw: string): { ok: true; value: number; text: string } | { ok: false; error: string } {
  const text = String(raw ?? "").trim().replace(/,/g, ".");
  if (!text) return { ok: true, value: NaN, text: "" };
  // Import/edit: có % → coi như trống (caller clear ô để user nhập lại).
  if (text.includes("%")) {
    return { ok: true, value: NaN, text: "" };
  }

  const n = Number(text);
  if (!Number.isFinite(n) || n <= 0) {
    return { ok: false, error: "Tuổi vàng/hàm lượng không hợp lệ." };
  }

  // Shorthand maps (PO 2026-12-04)
  if (n === 9999) return { ok: true, value: 999.9, text: "999.9" };
  if (n === 999) return { ok: true, value: 99.9, text: "99.9" };
  if (n === 420) return { ok: true, value: 0.42, text: "0.42" };

  if (n <= 0 || n > 1000) {
    return { ok: false, error: "Tuổi vàng/hàm lượng phải trong (0, 1000]." };
  }
  const rounded = Math.round(n * 1000) / 1000;
  return { ok: true, value: rounded, text: String(rounded) };
}

export function mapMetalClassLabel(label: string): string | null {
  const t = label.trim().toLowerCase();
  if (!t) return null;
  if (t.includes("vàng tích trữ") || t === "gold_investment") return "GOLD_INVESTMENT";
  if (t.includes("vàng trang sức") || t === "gold_jewelry") return "GOLD_JEWELRY";
  if (t.includes("bạc tích trữ") || t === "silver_investment") return "SILVER_INVESTMENT";
  if (t.includes("bạc trang sức") || t === "silver_jewelry") return "SILVER_JEWELRY";
  return null;
}
