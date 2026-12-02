import { describe, expect, it } from "vitest";
import { formatDay, formatTL, formatTLSigned, sourceLabel } from "./format";

describe("stok format", () => {
  it("TL biçimi", () => {
    expect(formatTL(12500.5)).toBe("12.500,5 TL");
    expect(formatTL("85000")).toBe("85.000 TL");
    expect(formatTL(null)).toBe("0 TL");
    expect(formatTL("abc")).toBe("0 TL");
  });
  it("işaretli TL", () => {
    expect(formatTLSigned(1200)).toBe("+1.200 TL");
    expect(formatTLSigned(-300)).toBe("-300 TL");
    expect(formatTLSigned(0)).toBe("0 TL");
  });
  it("tarih", () => {
    expect(formatDay("2026-12-03")).toBe("3 Aralık 2026");
    expect(formatDay(null)).toBe("");
    expect(formatDay("x")).toBe("");
  });
  it("kaynak etiketi", () => {
    expect(sourceLabel("line")).toBe("Müşteri hattı");
    expect(sourceLabel("supplier", "Örnek Toptan")).toBe("Örnek Toptan");
    expect(sourceLabel("supplier", null)).toBe("Tedarikçi");
    expect(sourceLabel(null)).toBe("");
  });
});
