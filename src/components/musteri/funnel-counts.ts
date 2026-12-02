/** Huni aşama sayıları ve yükleme sınırları (saf mantık). */

/** Açık aşamalar: aşama başına en çok bu kadar satır yüklenir. */
export const OPEN_STAGES = ["appointment", "thinking"] as const;
export const OPEN_LIMIT = 3000;
/** Kapanmış ve eski aşamalar: en yeni bu kadar satır yüklenir. */
export const CLOSED_LIMIT = 300;

export function stageLimit(stage: string): number {
  return (OPEN_STAGES as readonly string[]).includes(stage) ? OPEN_LIMIT : CLOSED_LIMIT;
}

export type StageCounts = Record<string, number>;

/**
 * İyimser taşımaları sayılara yansıtır: kaynak -1, hedef +1.
 * Başlangıç aşamasına geri dönen ya da aşaması değişmeyen kayıtlar sayılmaz.
 */
export function adjustCounts(
  counts: StageCounts,
  customers: { id: string; pipeline_stage: string | null }[],
  overrides: Record<string, string>,
): StageCounts {
  const out: StageCounts = { ...counts };
  for (const c of customers) {
    const to = overrides[c.id];
    if (!to || !c.pipeline_stage || to === c.pipeline_stage) continue;
    out[c.pipeline_stage] = Math.max(0, (out[c.pipeline_stage] ?? 0) - 1);
    out[to] = (out[to] ?? 0) + 1;
  }
  return out;
}
