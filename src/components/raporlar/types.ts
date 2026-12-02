/** report_range / report_range_member JSON yapısı (supabase/migrations/20261005000100_reached_distinct.sql). */
export type ReportTotals = {
  attempts: number;
  customers_called: number;
  reached: number;
  appointments: number;
  completed: number;
  rejected: number;
  declined: number;
  thinking: number;
  disqualified: number;
  pooled: number;
  unreachable: number;
  new_customers: number;
  /** Aralıktaki günlük atama satırı (çalışan x gün). */
  assigned: number;
};

/** report_intake JSON yapısı (supabase/migrations/20261007000600_report_intake.sql). */
export type Intake = {
  received: number;
  looked_at: number;
  waiting: number;
  waiting_now: number;
  waiting_now_unassigned: number;
  by_source: { source_detail: string; received: number; waiting: number }[];
  by_operator: { operator: string; received: number; waiting: number }[];
};

export function normalizeIntake(data: unknown): Intake | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  const n = (k: string) => (typeof d[k] === "number" ? (d[k] as number) : 0);
  return {
    received: n("received"),
    looked_at: n("looked_at"),
    waiting: n("waiting"),
    waiting_now: n("waiting_now"),
    waiting_now_unassigned: n("waiting_now_unassigned"),
    by_source: Array.isArray(d.by_source) ? (d.by_source as Intake["by_source"]) : [],
    by_operator: Array.isArray(d.by_operator) ? (d.by_operator as Intake["by_operator"]) : [],
  };
}

/** Geçmiş dönem (kapanmış müşteri) aramaları: bugünkü form müşterisi sayılmaz, ayrı raporlanır (supabase/migrations/20261008000300_archive_calls.sql). */
export type ArchiveReport = {
  claimed: number;
  attempts: number;
  customers_called: number;
  reached: number;
  appointments: number;
  completed: number;
  by_member: { member_id: string; full_name: string; claimed: number; attempts: number; customers_called: number; reached: number; appointments: number }[];
};

/** team: kiracı geneli (yönetici veya view_reports); member: tek çalışan. Kapsamı DB belirler. */
export type ReportScope = "team" | "member";

export type Report = {
  scope: ReportScope;
  member_id: string | null;
  totals: ReportTotals;
  rates: { reach_rate: number; appointment_rate: number; close_rate: number };
  by_member: { member_id: string; full_name: string; attempts: number; customers_called: number; reached: number; appointments: number; completed: number }[];
  by_day: { day: string; attempts: number; reached: number; appointments: number }[];
  by_outcome: { outcome: string; count: number }[];
  by_source: { source_detail: string; customers: number; appointments: number; completed: number }[];
  by_operator: { operator: string; customers: number; completed: number }[];
  archive: ArchiveReport;
};

export const OPERATOR_NAME: Record<string, string> = {
  VF: "Vodafone",
  TC: "Turkcell",
  TT: "Türk Telekom",
};

export const OUTCOME_NAME: Record<string, string> = {
  appointment: "Dükkana gelecek",
  callback: "Sonra ara",
  no_answer: "Açmadı",
  busy: "Meşgul",
  disqualified: "Uygun değil",
  not_interested: "İlgilenmiyor",
  wrong_number: "Yanlış numara",
};

/** 0.4132 -> "%41,3" (tam sayıysa ondalıksız). */
export function pct(rate: number): string {
  const v = Math.round(rate * 1000) / 10;
  return `%${v.toLocaleString("tr-TR", { maximumFractionDigits: 1 })}`;
}

/** Oran: pay/payda, payda 0 ise 0. */
export function ratio(n: number, d: number): number {
  return d > 0 ? Math.min(1, n / d) : 0;
}

export function isEmptyReport(r: Report): boolean {
  const t = r.totals;
  return (
    t.attempts === 0 &&
    t.appointments === 0 &&
    t.rejected === 0 &&
    t.declined === 0 &&
    t.thinking === 0 &&
    t.completed === 0 &&
    t.new_customers === 0 &&
    t.assigned === 0
  );
}

export type FunnelRow = {
  key: "appointment" | "rejected" | "declined" | "thinking" | "completed";
  label: string;
  hint: string;
  value: number;
  /** Dört müşteri aşamasının toplamındaki pay (0-1). Randevu satırı arama kaydı sayar, payı yok. */
  share: number | null;
};

/** Huni v2: 5 sonuç aşaması, sıralı değil. Randevu = arama kaydı; diğerleri farklı müşteri. */
export function funnelRows(t: ReportTotals): FunnelRow[] {
  const customerTotal = t.rejected + t.declined + t.thinking + t.completed;
  const share = (v: number) => ratio(v, customerTotal);
  return [
    { key: "appointment", label: "Dükkana gelecek", hint: "randevu verilen arama sayısı", value: t.appointments, share: null },
    { key: "rejected", label: "Her yer olumsuz", hint: "farklı müşteri", value: t.rejected, share: share(t.rejected) },
    { key: "declined", label: "Kabul etmedi", hint: "farklı müşteri", value: t.declined, share: share(t.declined) },
    { key: "thinking", label: "Düşünecek", hint: "farklı müşteri", value: t.thinking, share: share(t.thinking) },
    { key: "completed", label: "İşlem tamam", hint: "farklı müşteri", value: t.completed, share: share(t.completed) },
  ];
}

/** Dönen Json'u güvenli biçimde Report'a çevirir; eksik alanlar boş/0. */
export function normalizeReport(raw: unknown): Report {
  const o = (raw ?? {}) as Partial<Report>;
  const t = (o.totals ?? {}) as Partial<ReportTotals>;
  const n = (v: unknown) => (typeof v === "number" ? v : 0);
  return {
    // Bilinmeyen kapsam ekip sayılmaz: dar görünüm güvenli taraf
    scope: o.scope === "team" ? "team" : "member",
    member_id: typeof o.member_id === "string" ? o.member_id : null,
    totals: {
      attempts: n(t.attempts),
      customers_called: n(t.customers_called),
      reached: n(t.reached),
      appointments: n(t.appointments),
      completed: n(t.completed),
      rejected: n(t.rejected),
      declined: n(t.declined),
      thinking: n(t.thinking),
      disqualified: n(t.disqualified),
      pooled: n(t.pooled),
      unreachable: n(t.unreachable),
      new_customers: n(t.new_customers),
      assigned: n(t.assigned),
    },
    rates: {
      reach_rate: n(o.rates?.reach_rate),
      appointment_rate: n(o.rates?.appointment_rate),
      close_rate: n(o.rates?.close_rate),
    },
    by_member: o.by_member ?? [],
    by_day: o.by_day ?? [],
    by_outcome: o.by_outcome ?? [],
    by_source: o.by_source ?? [],
    by_operator: o.by_operator ?? [],
    archive: {
      claimed: n(o.archive?.claimed),
      attempts: n(o.archive?.attempts),
      customers_called: n(o.archive?.customers_called),
      reached: n(o.archive?.reached),
      appointments: n(o.archive?.appointments),
      completed: n(o.archive?.completed),
      by_member: o.archive?.by_member ?? [],
    },
  };
}
