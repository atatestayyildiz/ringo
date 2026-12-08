import { describe, expect, it } from "vitest";
import { dbErrorText, formatDay, imeiError, isValidImei, parseFilter, rpcFilter, waitingLabel } from "./model";

describe("cihaz modeli", () => {
  it("IMEI Luhn doğrular", () => {
    expect(isValidImei("490154203237518")).toBe(true);
    expect(isValidImei("490154203237519")).toBe(false);
    expect(isValidImei("49015420323751")).toBe(false);
    expect(isValidImei("49 0154-203237518")).toBe(true);
  });
  it("IMEI hata metni: boş isteğe bağlı, zorunluysa uyarı", () => {
    expect(imeiError("")).toBeNull();
    expect(imeiError("", true)).toBe("IMEI numarasını girin.");
    expect(imeiError("123")).toBe("IMEI 15 haneli ve geçerli olmalı.");
  });
  it("süzgeç eşlemesi", () => {
    expect(parseFilter("geciken")).toBe("geciken");
    expect(parseFilter("xx")).toBe("bekleyen");
    expect(parseFilter(null)).toBe("bekleyen");
    expect(rpcFilter("geciken")).toBe("overdue");
    expect(rpcFilter("tumu")).toBe("all");
  });
  it("metinler", () => {
    expect(formatDay("2026-12-08")).toBe("08.12.2026");
    expect(waitingLabel(0)).toBe("Bugün istendi");
    expect(waitingLabel(9)).toBe("9 gündür bekliyor");
  });
  it("hata eşlemesi ham metni göstermez", () => {
    expect(dbErrorText({ code: "22023", message: "Müşteri seçin." })).toBe("Müşteri seçin.");
    expect(dbErrorText({ code: "XX000", message: "relation foo" })).toBe("İşlem tamamlanamadı. Lütfen tekrar deneyin.");
    expect(dbErrorText({ code: "42501", message: "x" })).toBe("Bu işlem için yetkiniz yok.");
  });
});
