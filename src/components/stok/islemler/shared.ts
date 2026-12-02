/** İşlemler ekranının ortak tipleri ve saf yardımcıları (testli: shared.test.ts). */

export type TxKind = "purchase" | "sale";

export type TxItem = {
  kind: TxKind;
  id: string;
  date: string;
  created_at: string;
  subtype: string | null;
  counterparty: string | null;
  total: number;
  payment_method: string;
  status: "active" | "cancelled";
  line_count: number;
  items_summary?: string | null;
};

export type PartyRef = { id: string; kind: string; name: string; phone: string | null } | null;

type DetailBase = {
  id: string;
  status: "active" | "cancelled";
  total: number;
  payment_method: string;
  note: string | null;
  customer_id: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  party_id: string | null;
  party: PartyRef;
  cancel_reason: string | null;
  cancelled_at: string | null;
  created_at: string;
  created_by_name: string | null;
  cancelled_by_name: string | null;
};

export type PurchaseDetail = DetailBase & {
  source: "supplier" | "line";
  purchased_on: string;
  operator: string | null;
  installment_total: number | null;
  installment_months: number | null;
  lines: {
    line_id: string;
    brand: string;
    model: string;
    category: string;
    tracking: string;
    unit_id: string | null;
    serial: string | null;
    serial2: string | null;
    qty: number | null;
    unit_cost: number;
    amount: number;
    unit_status: string | null;
  }[];
};

export type SaleDetail = DetailBase & {
  buyer_kind: "party" | "customer" | "retail";
  sold_on: string;
  retail_name: string | null;
  retail_phone: string | null;
  cost_total: number;
  profit: number;
  lines: {
    line_id: string;
    brand: string;
    model: string;
    category: string;
    unit_id: string | null;
    serial: string | null;
    qty: number | null;
    unit_price: number;
    unit_cost: number;
    profit: number;
  }[];
};

export const PAYMENT_LABEL: Record<string, string> = { cash: "Nakit", card: "Kart", transfer: "Havale" };

export function paymentLabel(v: string | null | undefined): string {
  return (v && PAYMENT_LABEL[v]) || "";
}

export function kindLabel(kind: TxKind): string {
  return kind === "purchase" ? "Alış" : "Satış";
}

/** Karşı tarafın türü: hat / tedarikçi (alış); cari / müşteri / perakende (satış). */
export function subtypeLabel(kind: TxKind, subtype: string | null | undefined): string {
  if (kind === "purchase") return subtype === "line" ? "Müşteri hattı" : subtype === "supplier" ? "Tedarikçi" : "";
  if (subtype === "party") return "Cari";
  if (subtype === "customer") return "Müşteri";
  if (subtype === "retail") return "Perakende";
  return "";
}

export function itemsLabel(n: number, summary?: string | null): string {
  return summary?.trim() || `${n} kalem`;
}

/** "alis:<uuid>" / "satis:<uuid>" biçimindeki açma parametresi. */
export function parseOpenRef(raw: string | null | undefined): { kind: TxKind; id: string } | null {
  const m = /^(alis|satis):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(raw ?? "");
  if (!m) return null;
  return { kind: m[1].toLowerCase() === "alis" ? "purchase" : "sale", id: m[2] };
}

export function openRefHref(kind: TxKind, id: string): string {
  return `/stok/islemler?ac=${kind === "purchase" ? "alis" : "satis"}:${id}`;
}

export type Period = "tumu" | "bugun" | "7" | "ay";

export const PERIODS: { value: Period; label: string }[] = [
  { value: "tumu", label: "Tümü" },
  { value: "bugun", label: "Bugün" },
  { value: "7", label: "Son 7 gün" },
  { value: "ay", label: "Bu ay" },
];

export function parsePeriod(raw: string | null | undefined): Period {
  return raw === "bugun" || raw === "7" || raw === "ay" ? raw : "tumu";
}

/** Europe/Istanbul takvim günü, "YYYY-MM-DD". */
export function istanbulDay(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Dönem seçimini DB'ye giden from/to tarihlerine çevirir (to her zaman bugün; ileri tarih olamaz). */
export function periodRange(period: Period, now: Date = new Date()): { from: string | null; to: string | null } {
  if (period === "tumu") return { from: null, to: null };
  const today = istanbulDay(now);
  if (period === "bugun") return { from: today, to: today };
  if (period === "ay") return { from: `${today.slice(0, 8)}01`, to: today };
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 6);
  return { from: d.toISOString().slice(0, 10), to: today };
}

export function parseKind(raw: string | null | undefined): TxKind | null {
  return raw === "alis" ? "purchase" : raw === "satis" ? "sale" : null;
}
