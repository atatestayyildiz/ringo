import { describe, expect, it } from "vitest";
import { cleanQuery, isEmptyResult, isSearchable, type SearchResult } from "./shared";

const empty: SearchResult = { units: [], products: [], parties: [], customers: [], purchases: [], sales: [] };

describe("stok sorgusu", () => {
  it("arama metnini sadeleştirir", () => {
    expect(cleanQuery("  35  1234   ")).toBe("35 1234");
    expect(cleanQuery(undefined)).toBe("");
    expect(isSearchable("a")).toBe(false);
    expect(isSearchable("ab")).toBe(true);
  });

  it("boş sonucu tanır", () => {
    expect(isEmptyResult(empty)).toBe(true);
    expect(isEmptyResult({ ...empty, sales: [{ sale_id: "x" } as SearchResult["sales"][number]] })).toBe(false);
  });
});
