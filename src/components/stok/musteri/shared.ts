/** stock_customer_history çıktısı (migration sözleşmesi) ve türetilen satırlar. Saf. */

export type HistoryUnit = {
  unit_id: string;
  serial: string | null;
  brand: string;
  model: string;
  unit_cost: number | string;
  unit_status: string;
  sold_to: string | null;
  sold_on: string | null;
  sold_price: number | string | null;
};

export type HistoryPurchase = {
  purchase_id: string;
  purchased_on: string;
  total: number | string;
  payment_method: string;
  status: string;
  units: HistoryUnit[];
};

export type HistorySale = {
  sale_id: string;
  sold_on: string;
  total: number | string;
  payment_method: string;
  status: string;
  lines: { brand: string; model: string; serial: string | null; qty: number; unit_price: number | string }[];
};

export type CustomerHistory = { purchases: HistoryPurchase[]; sales: HistorySale[] };

/** İptal edilmiş işlemler müşteri kartında gösterilmez; yalnız etkin kayıtlar kalır. */
export function activeHistory(h: Partial<CustomerHistory> | null | undefined): CustomerHistory {
  return {
    purchases: (h?.purchases ?? []).filter((p) => p.status === "active"),
    sales: (h?.sales ?? []).filter((s) => s.status === "active"),
  };
}

export function isEmptyHistory(h: CustomerHistory): boolean {
  return h.purchases.length === 0 && h.sales.length === 0;
}
