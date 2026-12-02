/** Stok sorgusu (stock_search, stock_customer_history) tipleri ve saf yardımcıları. */

export type SearchResult = {
  units: {
    unit_id: string;
    serial: string | null;
    serial2: string | null;
    status: "in_stock" | "sold" | "void";
    cost: number | null;
    product_id: string;
    brand: string;
    model: string;
    category: string;
  }[];
  products: {
    product_id: string;
    brand: string;
    model: string;
    category: string;
    tracking: string;
    qty_on_hand: number;
    avg_cost: number | null;
    is_active: boolean;
  }[];
  parties: { party_id: string; kind: "firm" | "person"; name: string; phone: string | null; is_active: boolean }[];
  customers: { id: string; full_name: string; phone: string | null }[];
  purchases: {
    purchase_id: string;
    purchased_on: string;
    customer_id: string | null;
    customer_name: string | null;
    customer_phone: string | null;
    total: number;
    status: "active" | "cancelled";
  }[];
  sales: {
    sale_id: string;
    sold_on: string;
    buyer_kind: "customer" | "retail";
    name: string | null;
    phone: string | null;
    customer_id: string | null;
    total: number;
    status: "active" | "cancelled";
  }[];
};

export type CustomerHistory = {
  purchases: {
    purchase_id: string;
    purchased_on: string;
    total: number;
    payment_method: string;
    status: "active" | "cancelled";
    operator: string | null;
    installment_total: number | null;
    installment_months: number | null;
    units: {
      unit_id: string;
      serial: string | null;
      brand: string;
      model: string;
      unit_cost: number;
      unit_status: "in_stock" | "sold" | "void";
      sold_to: string | null;
      sold_on: string | null;
      sold_price: number | null;
    }[];
  }[];
  sales: {
    sale_id: string;
    sold_on: string;
    total: number;
    payment_method: string;
    status: "active" | "cancelled";
    lines: { brand: string; model: string; serial: string | null; qty: number | null; unit_price: number }[];
  }[];
};

/** Arama kutusu metni: boşlukları sadeleştirir. Aranacak en az 2 karakter olmalı. */
export function cleanQuery(raw: string | null | undefined): string {
  return String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
}

export function isSearchable(q: string): boolean {
  return q.length >= 2;
}

export function isEmptyResult(r: SearchResult): boolean {
  return (
    r.units.length === 0 &&
    r.products.length === 0 &&
    r.parties.length === 0 &&
    r.customers.length === 0 &&
    r.purchases.length === 0 &&
    r.sales.length === 0
  );
}
