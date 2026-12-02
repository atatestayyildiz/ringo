import { FunnelBoard } from "@/components/musteri/FunnelBoard";
import { FunnelDateBar } from "@/components/musteri/FunnelDateBar";
import { dayKey } from "@/lib/format";
import { CUSTOMER_COLUMNS, type Customer, type MemberLite } from "@/components/musteri/shared";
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

  let query = supabase.from("customers").select(CUSTOMER_COLUMNS).not("pipeline_stage", "is", null);
  if (day) query = query.eq("appointment_day", day);

  const [{ data, error }, { data: memberRows }] = await Promise.all([
    query.order("updated_at", { ascending: false }).limit(1000),
    supabase.from("members").select("id, full_name, is_active"),
  ]);

  const customers = (data ?? []) as Customer[];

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
        <FunnelBoard customers={customers} members={(memberRows ?? []) as MemberLite[]} day={day} />
      )}
    </div>
  );
}
