import { describe, expect, it } from "vitest";
import {
  customerHref,
  customerSearchFilter,
  findPhone,
  mapAddCustomerError,
  suggestPhone,
  validateAddForm,
} from "./customer";

describe("findPhone", () => {
  it("çeşitli yazımlar 05XXXXXXXXX olur", () => {
    expect(findPhone("numaram 0555 000 11 22 arayın")).toBe("05550001122");
    expect(findPhone("+90 555 000 11 22")).toBe("05550001122");
    expect(findPhone("5550001122")).toBe("05550001122");
    expect(findPhone("0555-000-11-22")).toBe("05550001122");
    expect(findPhone("905550001122")).toBe("05550001122");
  });
  it("telefon olmayan sayılar öneri olmaz", () => {
    expect(findPhone("fiyat 12500 TL")).toBeNull();
    expect(findPhone("0212 555 00 11")).toBeNull();
    expect(findPhone("55500011223344")).toBeNull();
    expect(findPhone(null)).toBeNull();
    expect(findPhone("")).toBeNull();
  });
});

describe("suggestPhone", () => {
  it("yalnız gelen mesajlara bakar, en yeniden başlar", () => {
    expect(
      suggestPhone([
        { direction: "in", body: "0555 000 11 22" },
        { direction: "out", body: "0555 999 88 77" },
        { direction: "in", body: "yeni numaram 0544 111 22 33" },
      ]),
    ).toBe("05441112233");
    expect(
      suggestPhone([
        { direction: "in", body: "0555 000 11 22" },
        { direction: "in", body: "merhaba" },
      ]),
    ).toBe("05550001122");
  });
  it("giden mesajdaki numara önerilmez", () => {
    expect(suggestPhone([{ direction: "out", body: "0555 000 11 22" }])).toBeNull();
    expect(suggestPhone([])).toBeNull();
  });
});

describe("validateAddForm", () => {
  it("ad ve telefon zorunlu, telefon geçerli olmalı", () => {
    expect(validateAddForm({ fullName: " ", phone: "05550001122" })).toMatch(/Ad/);
    expect(validateAddForm({ fullName: "Ayşe", phone: "" })).toMatch(/zorunlu/);
    expect(validateAddForm({ fullName: "Ayşe", phone: "123" })).toMatch(/Geçerli/);
    expect(validateAddForm({ fullName: "Ayşe", phone: "0555 000 11 22" })).toBeNull();
  });
});

describe("mapAddCustomerError", () => {
  const ID = "1b2c3d4e-0000-4000-8000-0123456789ab";
  it("telefon çakışması mevcut müşteri kimliğini taşır", () => {
    expect(
      mapAddCustomerError({ code: "23505", message: "ham", hint: "messenger_customer_exists", details: ID }),
    ).toEqual({ message: "Bu telefon zaten kayıtlı.", existingCustomerId: ID });
  });
  it("kimlik bozuksa kimlik verilmez", () => {
    const r = mapAddCustomerError({ code: "23505", hint: "messenger_customer_exists", details: "x" });
    expect(r.existingCustomerId).toBeUndefined();
    expect(r.message).toBe("Bu telefon zaten kayıtlı.");
  });
  it("müşteri çağırana görünmüyorsa kimlik yok, 'başka çalışanın müşterisi' mesajı", () => {
    const r = mapAddCustomerError({ code: "23505", message: "ham", hint: "messenger_customer_hidden", details: ID });
    expect(r).toEqual({ message: "Bu telefon başka bir çalışanın müşterisi. Yöneticinize danışın." });
    expect(r.existingCustomerId).toBeUndefined();
  });
  it("iş kuralı hatası olduğu gibi, ham hata genel metne çevrilir", () => {
    expect(mapAddCustomerError({ code: "22023", message: "Geçmiş bir gün seçilemez." }).message).toBe("Geçmiş bir gün seçilemez.");
    const raw = mapAddCustomerError({ code: "XX000", message: "relation foo does not exist" }).message;
    expect(raw).not.toContain("relation");
  });
  it("başka 23505 genel kayıt mesajı", () => {
    expect(mapAddCustomerError({ code: "23505", message: "dup" }).message).toBe("Bu kayıt zaten var.");
  });
});

describe("customerSearchFilter", () => {
  it("ad, telefon ve karışık", () => {
    expect(customerSearchFilter("Ayşe")).toBe("full_name.ilike.%Ayşe%");
    expect(customerSearchFilter("0555 000")).toBe("phone.ilike.%0555000%,phone_alt.ilike.%0555000%");
    expect(customerSearchFilter("Ali 555")).toBe("full_name.ilike.%Ali 555%,phone.ilike.%555%");
  });
  it("boş ve joker karakterler", () => {
    expect(customerSearchFilter("  ")).toBeNull();
    expect(customerSearchFilter("a,b)")).toBe("full_name.ilike.%a b%");
  });
});

describe("customerHref", () => {
  it("kimlikle açılır", () => {
    expect(customerHref("abc")).toBe("/musteriler?m=abc");
  });
});
