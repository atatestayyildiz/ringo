import { describe, expect, it } from "vitest";
import { moveItem } from "./quick-replies";

describe("moveItem", () => {
  it("yukarı ve aşağı taşır", () => {
    expect(moveItem(["a", "b", "c"], 1, 0)).toEqual(["b", "a", "c"]);
    expect(moveItem(["a", "b", "c"], 1, 2)).toEqual(["a", "c", "b"]);
  });
  it("sınır dışı değişiklik yapmaz (aynı dizi)", () => {
    const l = ["a", "b"];
    expect(moveItem(l, 0, -1)).toBe(l);
    expect(moveItem(l, 1, 2)).toBe(l);
    expect(moveItem(l, 1, 1)).toBe(l);
  });
  it("girdiyi değiştirmez", () => {
    const l = ["a", "b", "c"];
    moveItem(l, 0, 2);
    expect(l).toEqual(["a", "b", "c"]);
  });
});
