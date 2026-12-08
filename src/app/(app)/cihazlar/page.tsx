import { CihazWorkspace, type DeviceRow, type PrefillCustomer } from "@/components/cihaz/liste/CihazWorkspace";
import { istanbulToday, parseFilter, rpcFilter } from "@/lib/cihaz/model";
import { loadErrorText } from "@/lib/errors";
import { getSessionContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Cihaz talepleri" };
export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  const { member } = await getSessionContext();
  const sp = await searchParams;
  const filter = parseFilter(one(sp.d));
  const q = one(sp.q).trim().slice(0, 80);
  const page = Math.max(1, Number.parseInt(one(sp.s), 10) || 1);
  const yeni = one(sp.yeni);

  const supabase = await createClient();
  const [list, overdue, waiting, dealers, prefill] = await Promise.all([
    supabase.rpc("device_list", {
      p_filter: rpcFilter(filter),
      p_q: q || undefined,
      p_limit: PAGE_SIZE,
      p_offset: (page - 1) * PAGE_SIZE,
    }),
    supabase.rpc("device_overdue_count"),
    supabase.rpc("device_list", { p_filter: "waiting", p_limit: 1 }),
    supabase.from("device_dealers").select("id, name").eq("is_active", true).order("name"),
    UUID.test(yeni)
      ? supabase.from("customers").select("id, full_name, phone").eq("id", yeni).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const rows = (list.data ?? []) as DeviceRow[];
  const total = rows[0]?.total_count ?? 0;
  const waitingTotal = (waiting.data ?? [])[0]?.total_count ?? 0;
  const prefillCustomer: PrefillCustomer | null = prefill.data
    ? { id: prefill.data.id, full_name: prefill.data.full_name, phone: prefill.data.phone ?? "" }
    : null;

  return (
    <CihazWorkspace
      rows={rows}
      total={total}
      page={page}
      pageSize={PAGE_SIZE}
      filter={filter}
      q={q}
      overdueCount={typeof overdue.data === "number" ? overdue.data : 0}
      waitingCount={waitingTotal}
      dealers={(dealers.data ?? []).map((d) => ({ id: d.id, name: d.name }))}
      today={istanbulToday()}
      isManager={member.role === "manager"}
      prefill={prefillCustomer}
      openNew={yeni !== ""}
      loadError={list.error ? loadErrorText(list.error) : undefined}
    />
  );
}
