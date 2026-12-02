/** Satış formunun ortak tipleri ve saf yardımcıları. */

export type StockItem = {
  kind: "unit" | "qty";
  unit_id: string | null;
  product_id: string;
  category_id: string;
  category: string;
  brand: string;
  model: string;
  serial: string | null;
  cost: number | null;
  qty: number;
  avg_cost: number | null;
};

export type PartyOpt = {
  id: string;
  kind: "firm" | "person";
  name: string;
  phone: string | null;
};
export type CategoryOpt = { id: string; name: string };
export type CustomerOpt = {
  id: string;
  full_name: string;
  phone: string | null;
};

export type FoundUnit = {
  unit_id: string;
  serial: string;
  serial2: string | null;
  status: string;
  cost: number | null;
  product_id: string;
  brand: string;
  model: string;
  category: string;
};
export type FoundProduct = {
  product_id: string;
  brand: string;
  model: string;
  category: string;
  tracking: string;
  qty_on_hand: number;
  avg_cost: number | null;
};

/** Satış satırı (formdaki durum). */
export type Line = {
  key: string;
  kind: "unit" | "qty";
  unit_id: string | null;
  product_id: string;
  title: string;
  serial: string | null;
  cost: number;
  maxQty: number;
  qty: string;
  price: string;
};

export const lineKey = (l: {
  kind: "unit" | "qty";
  unit_id: string | null;
  product_id: string;
}) => (l.kind === "unit" ? `u:${l.unit_id}` : `p:${l.product_id}`);

export function itemToLine(it: StockItem): Line {
  return {
    key: lineKey(it),
    kind: it.kind,
    unit_id: it.unit_id,
    product_id: it.product_id,
    title: `${it.brand} ${it.model}`.trim(),
    serial: it.serial,
    cost: Number(it.kind === "unit" ? it.cost : it.avg_cost) || 0,
    maxQty: it.kind === "qty" ? Number(it.qty) || 0 : 1,
    qty: "1",
    price: "",
  };
}

/** "12.500,5" ya da "12500.5" -> 12500.5; geçersizse NaN. */
export function parseMoney(v: string): number {
  const t = v.trim().replace(/\s/g, "");
  if (!t) return Number.NaN;
  const norm = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t;
  return /^\d+(\.\d{1,2})?$/.test(norm) ? Number(norm) : Number.NaN;
}

export function lineQty(l: Line): number {
  return l.kind === "unit"
    ? 1
    : /^\d+$/.test(l.qty.trim())
      ? Number(l.qty.trim())
      : Number.NaN;
}

/** IMEI/seri karşılaştırma biçimi: boşluk atılır, büyük harf; yalnız rakam ve tire ise tire de atılır. */
export function normCode(v: string): string {
  let s = v.replace(/\s/g, "").toUpperCase();
  if (/^[0-9-]+$/.test(s)) s = s.replace(/-/g, "");
  return s;
}

export function totalsOf(lines: Line[]) {
  let total = 0;
  let cost = 0;
  for (const l of lines) {
    const p = parseMoney(l.price);
    const q = lineQty(l);
    if (Number.isFinite(p) && Number.isFinite(q)) total += p * q;
    if (Number.isFinite(q)) cost += l.cost * q;
  }
  return { total, cost, profit: total - cost };
}
