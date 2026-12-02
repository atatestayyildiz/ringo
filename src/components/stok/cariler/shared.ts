/** Cariler ekranının ortak tipleri ve biçimleri (saf). */

export type PartyRow = {
  id: string;
  kind: "firm" | "person";
  name: string;
  phone: string | null;
  note: string | null;
  is_active: boolean;
};

export type HistoryItem = { brand: string; model: string; serial: string | null; qty: number | null; amount: number };
type Tx = {
  total: number;
  payment_method: string;
  status: string;
  line_count: number;
  items_summary: string | null;
  items: HistoryItem[];
};
export type PartyHistory = {
  purchases: (Tx & { purchase_id: string; purchased_on: string })[];
  sales: (Tx & { sale_id: string; sold_on: string })[];
};

export const KIND_LABEL: Record<PartyRow["kind"], string> = { firm: "Firma", person: "Kişi" };

export const PAYMENT_LABEL: Record<string, string> = { cash: "Nakit", card: "Kart", transfer: "Havale" };

const TL = new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", maximumFractionDigits: 2 });
export const formatTl = (n: number) => TL.format(Number(n) || 0);

/** "2026-12-03" -> "03.12.2026" */
export function formatDay(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return y && m && d ? `${d}.${m}.${y}` : iso;
}
