import { describe, expect, it } from "vitest";
import { groupByOrigin, originOf } from "./model";

describe("originOf", () => {
  it("hiç havuza düşmemiş müşteri yeni", () => {
    expect(originOf({ archive: false, status: "pending", poolCount: 0 })).toBe("new");
  });
  it("havuzdan dönen müşteri", () => {
    expect(originOf({ archive: false, status: "retry", poolCount: 1 })).toBe("pool");
  });
  it("bugün havuza düşen yeni müşteri yeni kalır", () => {
    expect(originOf({ archive: false, status: "pool", poolCount: 1 })).toBe("new");
  });
  it("havuzdan dönüp yine havuza düşen müşteri havuzdan dönen kalır", () => {
    expect(originOf({ archive: false, status: "pool", poolCount: 2 })).toBe("pool");
  });
  it("geçmiş dönem müşterisi ayrı", () => {
    expect(originOf({ archive: true, status: "pending", poolCount: 0 })).toBe("archive");
  });
  it("randevuya gelmeyen müşteri Gecikenler", () => {
    expect(originOf({ archive: false, status: "pending", poolCount: 0, returnedReason: "missed_appointment" })).toBe("missed");
  });
  it("Gecikenler havuzdan dönenlerden önce gelir", () => {
    expect(originOf({ archive: false, status: "retry", poolCount: 2, returnedReason: "missed_appointment" })).toBe("missed");
  });
  it("geçmiş dönem Gecikenler'den önce gelir", () => {
    expect(originOf({ archive: true, status: "pending", poolCount: 0, returnedReason: "missed_appointment" })).toBe("archive");
  });
  it("işareti temizlenmiş müşteri eski kaynağına döner", () => {
    expect(originOf({ archive: false, status: "retry", poolCount: 1, returnedReason: null })).toBe("pool");
  });
});

describe("groupByOrigin", () => {
  it("yeni, havuz, geçmiş sırasıyla gruplar; grup içi sıra korunur; boş grup yok", () => {
    const list = [
      { id: "a", origin: "pool" as const },
      { id: "b", origin: "new" as const },
      { id: "c", origin: "pool" as const },
      { id: "d", origin: "new" as const },
      { id: "e", origin: "missed" as const },
    ];
    expect(groupByOrigin(list).map((g) => [g.origin, g.items.map((i) => i.id).join("")])).toEqual([
      ["new", "bd"],
      ["pool", "ac"],
      ["missed", "e"],
    ]);
  });
});
