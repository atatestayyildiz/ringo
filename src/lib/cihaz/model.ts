/** Cihaz talepleri ekranı için saf yardımcılar (süzgeç eşlemesi, IMEI doğrulama, metinler). */

export type Operator = "VF" | "TC" | "TT";
export const OPERATORS: { value: Operator; label: string }[] = [
  { value: "VF", label: "Vodafone" },
  { value: "TC", label: "Turkcell" },
  { value: "TT", label: "Türk Telekom" },
];

export type FilterId = "bekleyen" | "geciken" | "gelen" | "iptal" | "tumu";
export const FILTERS: { id: FilterId; label: string; rpc: "waiting" | "overdue" | "arrived" | "cancelled" | "all" }[] = [
  { id: "bekleyen", label: "Bekleyen", rpc: "waiting" },
  { id: "geciken", label: "Geciken", rpc: "overdue" },
  { id: "gelen", label: "Gelen", rpc: "arrived" },
  { id: "iptal", label: "İptal", rpc: "cancelled" },
  { id: "tumu", label: "Tümü", rpc: "all" },
];

/** URL'deki ?d= değerini süzgeç kimliğine çevirir; bilinmeyen değer Bekleyen olur. */
export function parseFilter(raw: string | null | undefined): FilterId {
  const v = (raw ?? "").trim().toLocaleLowerCase("tr");
  return FILTERS.some((f) => f.id === v) ? (v as FilterId) : "bekleyen";
}

export function rpcFilter(id: FilterId) {
  return FILTERS.find((f) => f.id === id)?.rpc ?? "waiting";
}

/** IMEI: boşluk ve tire temizlenir. */
export function cleanImei(raw: string): string {
  return raw.replace(/[\s-]/g, "");
}

export function isValidImei(raw: string): boolean {
  const s = cleanImei(raw);
  if (!/^\d{15}$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    let d = Number(s[14 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

/** Boş değer geçerli (IMEI isteğe bağlı); dolu ise 15 hane + Luhn. Hata metni ya da null. */
export function imeiError(raw: string, required = false): string | null {
  const s = cleanImei(raw);
  if (!s) return required ? "IMEI numarasını girin." : null;
  return isValidImei(s) ? null : "IMEI 15 haneli ve geçerli olmalı.";
}

export function operatorName(code: string | null | undefined): string {
  return OPERATORS.find((o) => o.value === code)?.label ?? (code ?? "");
}

/** "2026-12-08" -> "08.12.2026" (saat dilimi kaymasız). */
export function formatDay(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? `${m[3]}.${m[2]}.${m[1]}` : "";
}

export function waitingLabel(days: number | null | undefined): string {
  const n = days ?? 0;
  return n <= 0 ? "Bugün istendi" : `${n} gündür bekliyor`;
}

/** Europe/Istanbul takvim günü (YYYY-MM-DD). */
export function istanbulToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Cihaz RPC'lerinin Türkçe iş kuralı mesajları (22023, 23505) olduğu gibi gösterilir; gerisi genel mesaja çevrilir. */
export function dbErrorText(error: { code?: string | null; message?: string | null } | null | undefined): string {
  const code = error?.code ?? "";
  const message = error?.message ?? "";
  if ((code === "22023" || code === "23505") && message) return message;
  if (code === "42501") return "Bu işlem için yetkiniz yok.";
  return "İşlem tamamlanamadı. Lütfen tekrar deneyin.";
}
