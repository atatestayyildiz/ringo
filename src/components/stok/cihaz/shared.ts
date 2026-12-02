/** Cihaz geçmişi ekranının tipleri ve saf yardımcıları (testli: shared.test.ts). */

export type UnitStatus = "in_stock" | "sold" | "void";

export type UnitHistory = {
  unit: {
    unit_id: string;
    serial: string | null;
    serial2: string | null;
    status: UnitStatus;
    cost: number | null;
    attrs: Record<string, unknown> | null;
    product_id: string;
    brand: string;
    model: string;
    category_id: string;
    category: string;
    tracking: string;
  };
  events: UnitEvent[];
};

export type UnitEvent = {
  seq: number;
  kind: "purchase" | "sale" | "purchase_cancel" | "sale_cancel";
  at: string;
  ref_type: "purchase" | "sale";
  ref_id: string;
  by: string | null;
  date: string | null;
  source: "supplier" | "line" | null;
  buyer_kind: "party" | "customer" | "retail" | null;
  counterparty: string | null;
  customer_id: string | null;
  party_id: string | null;
  amount: number | null;
  unit_cost: number | null;
  profit: number | null;
  payment_method: string | null;
  ref_status: "active" | "cancelled" | null;
  cancel_reason: string | null;
};

export const STATUS_LABEL: Record<UnitStatus, string> = {
  in_stock: "Stokta",
  sold: "Satıldı",
  void: "Alışı iptal edildi",
};

export function statusLabel(s: string | null | undefined): string {
  return STATUS_LABEL[s as UnitStatus] ?? "";
}

/** Zaman çizelgesinde bir olayın başlığı. Satıştan sonraki alış "Yeniden alındı" olur. */
export function eventTitle(ev: UnitEvent, earlier: UnitEvent[]): string {
  switch (ev.kind) {
    case "purchase":
      return earlier.some((e) => e.kind === "sale") ? "Yeniden alındı" : "Alındı";
    case "sale":
      return "Satıldı";
    case "purchase_cancel":
      return "Alış iptal edildi";
    case "sale_cancel":
      return "Satış iptal edildi";
    default:
      return "";
  }
}

/** Olayın karşı tarafının türü ("Müşteri hattı", "Tedarikçi", "Cari", "Müşteri", "Perakende"). */
export function counterpartyKind(ev: UnitEvent): string {
  if (ev.ref_type === "purchase") return ev.source === "line" ? "Müşteri hattı" : ev.source === "supplier" ? "Tedarikçi" : "";
  if (ev.buyer_kind === "party") return "Cari";
  if (ev.buyer_kind === "customer") return "Müşteri";
  if (ev.buyer_kind === "retail") return "Perakende";
  return "";
}
