import { describe, expect, it } from "vitest";
import { resolvePeriod } from "./period";

describe("resolvePeriod", () => {
  it("varsayılan bu ay", () => {
    expect(resolvePeriod({}, "2026-12-03")).toEqual({ key: "bu-ay", from: "2026-12-01", to: "2026-12-03" });
  });
  it("geçen ay, ocakta önceki yıl", () => {
    expect(resolvePeriod({ donem: "gecen-ay" }, "2026-12-03")).toEqual({ key: "gecen-ay", from: "2026-11-01", to: "2026-11-30" });
    expect(resolvePeriod({ donem: "gecen-ay" }, "2027-01-10")).toEqual({ key: "gecen-ay", from: "2026-12-01", to: "2026-12-31" });
  });
  it("son 30 gün bugün dahil", () => {
    expect(resolvePeriod({ donem: "son-30" }, "2026-12-03")).toEqual({ key: "son-30", from: "2026-11-04", to: "2026-12-03" });
  });
  it("bu yıl ocak başından bugüne", () => {
    expect(resolvePeriod({ donem: "bu-yil" }, "2026-12-03")).toEqual({ key: "bu-yil", from: "2026-01-01", to: "2026-12-03" });
  });
  it("bu yıl ocak başından bugüne", () => {
    expect(resolvePeriod({ donem: "bu-yil" }, "2026-12-03")).toEqual({ key: "bu-yil", from: "2026-01-01", to: "2026-12-03" });
  });
  it("özel aralık geçerliyse", () => {
    expect(resolvePeriod({ donem: "ozel", bas: "2026-10-01", bit: "2026-10-31" }, "2026-12-03")).toEqual({
      key: "ozel",
      from: "2026-10-01",
      to: "2026-10-31",
    });
  });
  it("özel aralık bozuksa bu aya düşer", () => {
    expect(resolvePeriod({ donem: "ozel", bas: "2026-10-31", bit: "2026-10-01" }, "2026-12-03").key).toBe("bu-ay");
    expect(resolvePeriod({ donem: "ozel", bas: "2026-02-30", bit: "2026-03-01" }, "2026-12-03").key).toBe("bu-ay");
    expect(resolvePeriod({ donem: "x" }, "2026-12-03").key).toBe("bu-ay");
  });
});
