import { describe, expect, it } from "vitest";
import { activeHistory, isEmptyHistory } from "./shared";

describe("activeHistory", () => {
  it("iptal edilenleri atar", () => {
    const h = activeHistory({
      purchases: [
        { purchase_id: "a", purchased_on: "2026-12-01", total: 1, payment_method: "cash", status: "active", units: [] },
        { purchase_id: "b", purchased_on: "2026-12-01", total: 1, payment_method: "cash", status: "cancelled", units: [] },
      ],
      sales: [],
    });
    expect(h.purchases.map((p) => p.purchase_id)).toEqual(["a"]);
    expect(isEmptyHistory(h)).toBe(false);
  });
  it("boş ya da null güvenli", () => {
    expect(isEmptyHistory(activeHistory(null))).toBe(true);
  });
});
