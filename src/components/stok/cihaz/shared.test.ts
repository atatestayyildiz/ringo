import { describe, expect, it } from "vitest";
import { counterpartyKind, eventTitle, statusLabel, type UnitEvent } from "./shared";

function ev(kind: UnitEvent["kind"], extra: Partial<UnitEvent> = {}): UnitEvent {
  return {
    seq: 1,
    kind,
    at: "2026-12-03T10:00:00Z",
    ref_type: kind.startsWith("sale") ? "sale" : "purchase",
    ref_id: "x",
    by: null,
    date: "2026-12-03",
    source: null,
    buyer_kind: null,
    counterparty: null,
    customer_id: null,
    party_id: null,
    amount: null,
    unit_cost: null,
    profit: null,
    payment_method: null,
    ref_status: "active",
    cancel_reason: null,
    ...extra,
  };
}

describe("cihaz geçmişi", () => {
  it("durum etiketleri", () => {
    expect(statusLabel("in_stock")).toBe("Stokta");
    expect(statusLabel("sold")).toBe("Satıldı");
    expect(statusLabel("void")).toBe("Alışı iptal edildi");
  });

  it("satıştan sonraki alış yeniden alım sayılır", () => {
    const first = ev("purchase");
    const sale = ev("sale");
    expect(eventTitle(first, [])).toBe("Alındı");
    expect(eventTitle(ev("purchase"), [first, sale])).toBe("Yeniden alındı");
    expect(eventTitle(ev("purchase_cancel"), [first])).toBe("Alış iptal edildi");
    expect(eventTitle(ev("sale_cancel"), [first, sale])).toBe("Satış iptal edildi");
  });

  it("karşı taraf türü", () => {
    expect(counterpartyKind(ev("purchase", { source: "line" }))).toBe("Müşteri hattı");
    expect(counterpartyKind(ev("purchase", { source: "supplier" }))).toBe("Tedarikçi");
    expect(counterpartyKind(ev("sale", { buyer_kind: "retail" }))).toBe("Perakende");
  });
});
