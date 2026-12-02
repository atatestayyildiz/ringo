import { describe, expect, it } from "vitest";
import { kindLabel, openRefHref, parseKind, parseOpenRef, parsePeriod, periodRange, subtypeLabel } from "./shared";

const ID = "3b9f0c52-1d4e-4a7b-8c21-0f5a6d7e8b90";

describe("işlemler yardımcıları", () => {
  it("açma parametresini ayrıştırır", () => {
    expect(parseOpenRef(`alis:${ID}`)).toEqual({ kind: "purchase", id: ID });
    expect(parseOpenRef(`satis:${ID}`)).toEqual({ kind: "sale", id: ID });
    expect(parseOpenRef("satis:x")).toBeNull();
    expect(parseOpenRef(undefined)).toBeNull();
    expect(openRefHref("sale", ID)).toBe(`/stok/islemler?ac=satis:${ID}`);
  });

  it("dönem aralığını İstanbul gününe göre hesaplar", () => {
    const now = new Date("2026-12-10T21:30:00Z"); // İstanbul'da 11 Aralık 00:30
    expect(periodRange("tumu", now)).toEqual({ from: null, to: null });
    expect(periodRange("bugun", now)).toEqual({ from: "2026-12-11", to: "2026-12-11" });
    expect(periodRange("ay", now)).toEqual({ from: "2026-12-01", to: "2026-12-11" });
    expect(periodRange("7", now)).toEqual({ from: "2026-12-05", to: "2026-12-11" });
  });

  it("bilinmeyen dönem ve tür güvenli varsayılana düşer", () => {
    expect(parsePeriod("x")).toBe("tumu");
    expect(parsePeriod("ay")).toBe("ay");
    expect(parseKind("alis")).toBe("purchase");
    expect(parseKind("satis")).toBe("sale");
    expect(parseKind("hepsi")).toBeNull();
  });

  it("etiketler", () => {
    expect(kindLabel("purchase")).toBe("Alış");
    expect(subtypeLabel("purchase", "line")).toBe("Müşteri hattı");
    expect(subtypeLabel("sale", "retail")).toBe("Perakende");
    expect(subtypeLabel("sale", "party")).toBe("Cari");
  });
});
