type Money = number | string;

export type ReportLine = {
  sale_id: string;
  sold_on: string;
  brand: string;
  model: string;
  category: string;
  unit_id: string | null;
  serial: string | null;
  qty: number;
  unit_cost: Money;
  unit_price: Money;
  profit: Money;
  source: "line" | "supplier";
  buyer: string | null;
};

export type Report = {
  from: string;
  to: string;
  purchase_total: Money;
  sale_total: Money;
  cost_total: Money;
  profit: Money;
  by_category: { category_id: string; category: string; qty: number; sale_total: Money; cost_total: Money; profit: Money }[];
  by_source: { source: "line" | "supplier"; purchase_total: Money; sale_total: Money; cost_total: Money; profit: Money }[];
  lines: ReportLine[];
};
