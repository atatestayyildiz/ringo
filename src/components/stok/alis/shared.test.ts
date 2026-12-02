import { describe, expect, it } from "vitest";
import { fold, parseAmount, splitLineError } from "./shared";

describe("alış formu yardımcıları", () => {
  it("tutar ayrıştırma", () => {
    expect(parseAmount("50000")).toBe(50000);
    expect(parseAmount("50.000")).toBe(50000);
    expect(parseAmount("1.250,75")).toBe(1250.75);
    expect(parseAmount("12,5")).toBe(12.5);
    expect(parseAmount("0")).toBe(0);
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("1,234")).toBeNull();
  });
  it("katlama", () => {
    expect(fold("İPHONE Şişe")).toBe("iphone sise");
    expect(fold("  Çağrı  Ümit ")).toBe("cagri umit");
  });
  it("satır hatası ayrıştırma", () => {
    expect(splitLineError("Satır 2: 123 zaten stokta.")).toEqual({ line: 2, text: "123 zaten stokta." });
    expect(splitLineError("ürün seçin.")).toEqual({ line: null, text: "ürün seçin." });
  });
});
