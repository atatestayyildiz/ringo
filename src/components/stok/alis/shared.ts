/** Alış formunun ortak tipleri ve saf yardımcıları. */
import type { FieldDef } from "@/lib/stok/attrs";

export type Tracking = "imei" | "serial" | "qty";
export type Source = "line" | "supplier";

export type AlisCategory = { id: string; name: string; tracking: Tracking };
export type AlisProduct = { id: string; category_id: string; brand: string; model: string };
export type AlisParty = { id: string; name: string; phone: string | null; kind: "firm" | "person" };
export type AlisCustomer = { id: string; full_name: string; phone: string };
export type { FieldDef };

/** Türkçe katlama (aramada büyük/küçük harf, ı/i, ş/s...). */
export function fold(s: string): string {
  return s
    .replace(/İ/g, "i")
    .replace(/I/g, "i")
    .toLowerCase()
    .replace(/ı/g, "i")
    .replace(/ş/g, "s")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .replace(/\s+/g, " ")
    .trim();
}

/** "50.000", "50000,5", "1.250,75", "12.5" -> sayı. Boş ya da bozuksa null. */
export function parseAmount(raw: string): number | null {
  let t = raw.replace(/\s|TL/gi, "");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** DB hatası "Satır 2: ..." ile başlıyorsa satır numarasını (1 tabanlı) ve temiz metni ayırır. */
export function splitLineError(message: string): { line: number | null; text: string } {
  const m = /^Satır (\d+):\s*([\s\S]*)$/.exec(message);
  if (!m) return { line: null, text: message };
  const t = m[2];
  return { line: Number(m[1]), text: t.charAt(0).toUpperCase() + t.slice(1) };
}

/** Bugünün tarihi (Europe/Istanbul), YYYY-MM-DD. */
export function todayIstanbul(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());
}
