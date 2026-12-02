import { describe, expect, it } from "vitest";
import { CLOSED_LIMIT, OPEN_LIMIT, adjustCounts, stageLimit } from "./funnel-counts";

describe("stageLimit", () => {
  it("açık aşamalar 3000, diğerleri 300", () => {
    expect(stageLimit("appointment")).toBe(OPEN_LIMIT);
    expect(stageLimit("thinking")).toBe(OPEN_LIMIT);
    for (const s of ["rejected", "declined", "completed", "visited", "not_interested"])
      expect(stageLimit(s)).toBe(CLOSED_LIMIT);
  });
});

describe("adjustCounts", () => {
  const customers = [
    { id: "a", pipeline_stage: "appointment" },
    { id: "b", pipeline_stage: "thinking" },
  ];
  const counts = { appointment: 2000, thinking: 10, completed: 5 };

  it("kaynak -1, hedef +1", () => {
    const r = adjustCounts(counts, customers, { a: "completed" });
    expect(r).toEqual({ appointment: 1999, thinking: 10, completed: 6 });
  });
  it("aynı aşamaya taşıma sayıyı değiştirmez", () => {
    expect(adjustCounts(counts, customers, { a: "appointment" })).toEqual(counts);
  });
  it("girdiyi değiştirmez, yüklü olmayan hedefi sıfırdan sayar", () => {
    const r = adjustCounts(counts, customers, { b: "declined" });
    expect(r.declined).toBe(1);
    expect(r.thinking).toBe(9);
    expect(counts.thinking).toBe(10);
  });
});
