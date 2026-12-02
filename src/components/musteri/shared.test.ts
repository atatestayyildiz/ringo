import { describe, expect, it } from "vitest";
import { FILTER_STAGES, LEGACY_STAGES, MAIN_STAGES, STAGE_LABEL, filterStageLabel, shareOf } from "./shared";

describe("aşama listeleri", () => {
  it("ana aşamalar yeni 5, sıralı", () => {
    expect([...MAIN_STAGES]).toEqual(["appointment", "rejected", "declined", "thinking", "completed"]);
  });
  it("eski aşamalar ana listede yok ve hepsinin etiketi var", () => {
    for (const s of LEGACY_STAGES) {
      expect((MAIN_STAGES as readonly string[]).includes(s)).toBe(false);
      expect(STAGE_LABEL[s]).toBeTruthy();
    }
    for (const s of MAIN_STAGES) expect(STAGE_LABEL[s]).toBeTruthy();
  });
  it("süzgeç 9 aşama; eskilere (eski) eklenir", () => {
    expect(FILTER_STAGES).toHaveLength(9);
    expect(filterStageLabel("visited")).toBe("Geldi (eski)");
    expect(filterStageLabel("thinking")).toBe("Düşünecek");
    expect(STAGE_LABEL.rejected).toBe("Her yer olumsuz");
  });
  it("toplam oranı", () => {
    expect(shareOf(1, 4)).toBe(25);
    expect(shareOf(0, 0)).toBe(0);
  });
});
