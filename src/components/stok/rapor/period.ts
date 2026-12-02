/** Rapor dönemi: URL parametresinden (donem, bas, bit) gün aralığı. Saf; testli. Günler YYYY-MM-DD. */

export type PeriodKey = "bu-ay" | "gecen-ay" | "son-30" | "bu-yil" | "ozel";

export const PERIOD_LABEL: Record<PeriodKey, string> = {
  "bu-ay": "Bu ay",
  "gecen-ay": "Geçen ay",
  "son-30": "Son 30 gün",
  "bu-yil": "Bu yıl",
  ozel: "Özel aralık",
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function validDay(s: string): boolean {
  if (!DAY.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function addDays(s: string, n: number): string {
  const d = new Date(`${s}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export type Period = { key: PeriodKey; from: string; to: string };

/** today: Europe/Istanbul günü (YYYY-MM-DD). Geçersiz ya da eksik girdi "Bu ay"a düşer. */
export function resolvePeriod(input: { donem?: string; bas?: string; bit?: string }, today: string): Period {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const monthStart = `${today.slice(0, 7)}-01`;
  if (input.donem === "gecen-ay") {
    const py = m === 1 ? y - 1 : y;
    const pm = m === 1 ? 12 : m - 1;
    const from = `${py}-${String(pm).padStart(2, "0")}-01`;
    return { key: "gecen-ay", from, to: addDays(monthStart, -1) };
  }
  if (input.donem === "son-30") return { key: "son-30", from: addDays(today, -29), to: today };
  if (input.donem === "bu-yil") return { key: "bu-yil", from: `${today.slice(0, 4)}-01-01`, to: today };
  if (input.donem === "bu-yil") return { key: "bu-yil", from: `${today.slice(0, 4)}-01-01`, to: today };
  if (input.donem === "ozel") {
    const bas = input.bas ?? "";
    const bit = input.bit ?? "";
    if (validDay(bas) && validDay(bit) && bas <= bit) return { key: "ozel", from: bas, to: bit };
  }
  return { key: "bu-ay", from: monthStart, to: today };
}
