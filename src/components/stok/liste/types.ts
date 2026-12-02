import type { FieldDef } from "@/lib/stok/attrs";

export type CategoryRow = { id: string; name: string; tracking: string; sort: number; is_active: boolean };

export type ProductRow = {
  id: string;
  category_id: string;
  brand: string;
  model: string;
  attrs: Record<string, unknown>;
  is_active: boolean;
  qty_on_hand: number;
};

/** stock_list_stock öğesi. */
export type StockItem = {
  kind: "unit" | "qty";
  unit_id: string | null;
  product_id: string;
  category_id: string;
  category: string;
  brand: string;
  model: string;
  serial: string | null;
  serial2: string | null;
  cost: number | null;
  qty: number;
  avg_cost: number | null;
  purchased_on: string | null;
  source: "line" | "supplier" | null;
  source_name: string | null;
};

export type Summary = {
  units_in_stock: number;
  qty_in_stock: number;
  stock_value: number;
  month_sale_total: number;
  month_profit: number;
};

export type { FieldDef };
