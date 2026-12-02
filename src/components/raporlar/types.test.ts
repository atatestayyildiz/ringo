import { describe, expect, it } from "vitest";
import { funnelRows, isEmptyReport, normalizeReport } from "./types";

describe("funnelRows", () => {
  const t = normalizeReport({
    totals: { appointments: 9, rejected: 1, declined: 2, thinking: 3, completed: 4 },
  }).totals;

  it("yeni 5 aşamayı sırayla verir", () => {
    const rows = funnelRows(t);
    expect(rows.map((r) => r.key)).toEqual(["appointment", "rejected", "declined", "thinking", "completed"]);
    expect(rows.map((r) => r.label)).toEqual([
      "Dükkana gelecek",
      "Her yer olumsuz",
      "Kabul etmedi",
      "Düşünecek",
      "İşlem tamam",
    ]);
    expect(rows.map((r) => r.value)).toEqual([9, 1, 2, 3, 4]);
  });

  it("pay yalnız dört müşteri aşamasının toplamındandır; randevu satırında pay yok", () => {
    const rows = funnelRows(t);
    expect(rows[0].share).toBeNull();
    expect(rows[1].share).toBeCloseTo(0.1);
    expect(rows[4].share).toBeCloseTo(0.4);
  });

  it("hepsi sıfırsa pay 0", () => {
    const rows = funnelRows(normalizeReport({}).totals);
    expect(rows.slice(1).every((r) => r.share === 0)).toBe(true);
  });

  it("boş rapor tespiti yeni alanlara bakar", () => {
    expect(isEmptyReport(normalizeReport({}))).toBe(true);
    expect(isEmptyReport(normalizeReport({ totals: { thinking: 1 } }))).toBe(false);
  });
});
