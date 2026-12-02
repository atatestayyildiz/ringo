import { describe, expect, it } from "vitest";
import { MAIN_STAGES, STAGE_LABEL, shareOf } from "./shared";

describe("aşama listeleri", () => {
  it("ana aşamalar yeni 5, sıralı", () => {
    expect([...MAIN_STAGES]).toEqual(["appointment", "rejected", "declined", "thinking", "completed"]);
  });
  it("ana aşamaların etiketi var; geçmiş olay etiketleri korunur", () => {
    for (const s of MAIN_STAGES) expect(STAGE_LABEL[s]).toBeTruthy();
    expect(STAGE_LABEL.visited).toBe("Geldi");
    expect(STAGE_LABEL.rejected).toBe("Her yer olumsuz");
  });
  it("toplam oranı", () => {
    expect(shareOf(1, 4)).toBe(25);
    expect(shareOf(0, 0)).toBe(0);
  });
});
