/** Stok ekranlarının ortak biçimleyicileri (TL, tarih, kaynak etiketi). Saf; testli. */

const TL = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

function num(v: number | string | null | undefined): number {
  const n = typeof v === "string" ? Number(v) : (v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

/** 12500.5 -> "12.500,5 TL". Sayı değilse "0 TL". */
export function formatTL(v: number | string | null | undefined): string {
  return `${TL.format(num(v))} TL`;
}

/** Kâr/zarar: artıda "+1.200 TL", eksideki "-300 TL". */
export function formatTLSigned(v: number | string | null | undefined): string {
  const n = num(v);
  return `${n > 0 ? "+" : ""}${TL.format(n)} TL`;
}

/** "2026-12-03" -> "3 Aralık 2026". Boş ya da bozuksa "". */
export function formatDay(v: string | null | undefined): string {
  if (!v || !/^\d{4}-\d{2}-\d{2}/.test(v)) return "";
  return new Date(`${v.slice(0, 10)}T12:00:00+03:00`).toLocaleDateString("tr-TR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Istanbul",
  });
}

/** Stok satırının kaynağı: hat alışı ya da tedarikçi adı. */
export function sourceLabel(source: string | null | undefined, partyName?: string | null): string {
  if (source === "line") return "Müşteri hattı";
  if (source === "supplier") return partyName?.trim() || "Tedarikçi";
  return "";
}
