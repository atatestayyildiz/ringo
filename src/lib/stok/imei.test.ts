import { describe, expect, it } from "vitest";
import { imeiWarning, isValidImei, luhnValid, normalizeSerial, serialWarning } from "./imei";

describe("imei", () => {
  it("Luhn geçerli kurgusal IMEI kabul edilir", () => {
    expect(luhnValid("356938035643809")).toBe(true);
    expect(isValidImei("356938035643809")).toBe(true);
    expect(isValidImei("3569 3803 5643 809")).toBe(true);
    expect(isValidImei("356938-035643-809")).toBe(true);
  });
  it("sağlaması tutmayan, kısa ve harfli reddedilir", () => {
    expect(isValidImei("356938035643808")).toBe(false);
    expect(isValidImei("35693803564380")).toBe(false);
    expect(isValidImei("35693803564380a")).toBe(false);
    expect(isValidImei("")).toBe(false);
  });
  it("normalize: boşluk atılır, büyük harf, rakamda tire atılır", () => {
    expect(normalizeSerial(" ab 12-3 ")).toBe("AB12-3");
    expect(normalizeSerial("1234-5678")).toBe("12345678");
    expect(normalizeSerial(null)).toBe("");
  });
  it("uyarı metinleri", () => {
    expect(imeiWarning("")).toBeNull();
    expect(imeiWarning("356938035643809")).toBeNull();
    expect(imeiWarning("3569")).toContain("15 haneli");
    expect(imeiWarning("356938035643808")).toContain("sağlaması");
    expect(imeiWarning("abc")).toContain("rakam");
    expect(serialWarning("ab")).toContain("3-40");
    expect(serialWarning("ABC123")).toBeNull();
  });
});
