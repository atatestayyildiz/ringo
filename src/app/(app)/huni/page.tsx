import { FunnelBoard } from "@/components/musteri/FunnelBoard";
import { FunnelDateBar } from "@/components/musteri/FunnelDateBar";
import { dayKey } from "@/lib/format";
import { stageLimit } from "@/components/musteri/funnel-counts";
import {
  CUSTOMER_COLUMNS,
  MAIN_STAGES,
  type Customer,
  type MemberLite,
} from "@/components/musteri/shared";
import { getSessionContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Huni" };

export default async function Page({ searchParams }: { searchParams: Promise<{ gun?: string }> }) {
  const { gun } = await searchParams;
  await getSessionContext();
  const supabase = await createClient();
  const today = dayKey(new Date());
  // Randevu gününe göre süzme; randevu günü aşama ilerleyince de korunur
  const day = typeof gun === "string" && /^\d{4}-\d{2}-\d{2}$/.test(gun) ? gun : null;

  // Gerçek adet: aşama başına ayrı sayım (yüklenen satır sayısından bağımsız)
  const countStage = async (stage: string) => {
    let q = supabase.from("customers").select("id", { count: "exact", head: true }).eq("pipeline_stage", stage);
    if (day) q = q.eq("appointment_day", day);
    const { count, error } = await q;
    return { stage, count: count ?? 0, error };
  };

  // Satırlar: aşama başına en yeni N kayıt. API tek istekte en çok 1000 satır döndürdüğü için sayfalanır.
  const PAGE_SIZE = 1000;
  const loadStage = async (stage: string) => {
    const max = stageLimit(stage);
    const rows: Customer[] = [];
    let error: unknown = null;
    for (let from = 0; from < max; from += PAGE_SIZE) {
      const to = Math.min(from + PAGE_SIZE, max) - 1;
      let q = supabase.from("customers").select(CUSTOMER_COLUMNS).eq("pipeline_stage", stage);
      if (day) q = q.eq("appointment_day", day);
      const { data, error: e } = await q
        .order("updated_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to);
      if (e) {
        error = e;
        break;
      }
      const page = (data ?? []) as unknown as Customer[];
      rows.push(...page);
      if (page.length < to - from + 1) break;
    }
    return { rows, error };
  };

  const allStages: string[] = [...MAIN_STAGES];
  const [countResults, rowResults, { data: memberRows }] = await Promise.all([
    Promise.all(allStages.map(countStage)),
    Promise.all(allStages.map(loadStage)),
    supabase.from("members").select("id, full_name, is_active"),
  ]);

  const error = countResults.find((r) => r.error)?.error ?? rowResults.find((r) => r.error)?.error ?? null;
  const counts: Record<string, number> = Object.fromEntries(countResults.map((r) => [r.stage, r.count]));
  const customers = rowResults.flatMap((r) => r.rows);

  return (
    <div className="view-huni">
      <div className="page-head">
        <h1>Huni</h1>
        <p>Dükkana gelecek müşterilerden işlemi tamamlananlara kadar aşamalar.</p>
        <FunnelDateBar day={day} today={today} />
      </div>
      {error ? (
        <div className="form-error" role="alert">
          Huni yüklenemedi. Sayfayı yenileyin; sorun sürerse yöneticinize bildirin.
        </div>
      ) : (
        <FunnelBoard customers={customers} counts={counts} members={(memberRows ?? []) as MemberLite[]} day={day} />
      )}
    </div>
  );
}
