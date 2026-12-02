import { describe, expect, it } from "vitest";
import { fieldsFor, missingRequired, setAttr, toAttrValues, type FieldDef } from "./attrs";

const f = (o: Partial<FieldDef>): FieldDef => ({
  id: "1", key: "k", label: "K", type: "text", options: [], required: false, level: "product", sort: 0, is_active: true, ...o,
});

describe("attrs", () => {
  it("seviye ve aktifliğe göre süzer, sıralar", () => {
    const list = [f({ key: "b", sort: 2 }), f({ key: "a", sort: 1 }), f({ key: "u", level: "unit" }), f({ key: "x", is_active: false })];
    expect(fieldsFor(list, "product").map((x) => x.key)).toEqual(["a", "b"]);
    expect(fieldsFor(list, "unit").map((x) => x.key)).toEqual(["u"]);
  });
  it("zorunlu eksikleri bulur", () => {
    const list = [f({ key: "a", required: true }), f({ key: "b", required: true }), f({ key: "c" })];
    expect(missingRequired(list, "product", { a: "x" })).toEqual(["b"]);
    expect(missingRequired(list, "product", { a: " ", b: 0 })).toEqual(["a"]);
  });
  it("boş değer anahtarı siler, sayı alanı sayı yazar", () => {
    const num = f({ key: "n", type: "number" });
    expect(setAttr(num, {}, "12,5")).toEqual({ n: 12.5 });
    expect(setAttr(num, { n: 3 }, "")).toEqual({});
    expect(setAttr(f({ key: "t" }), { n: 1 }, "abc")).toEqual({ n: 1, t: "abc" });
  });
  it("jsonb'yi indirger", () => {
    expect(toAttrValues({ a: "x", b: 2, c: null, d: [1] })).toEqual({ a: "x", b: 2 });
    expect(toAttrValues(null)).toEqual({});
  });
});
