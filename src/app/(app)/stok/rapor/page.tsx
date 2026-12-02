import { resolvePeriod } from "@/components/stok/rapor/period";
import { exportHref, PeriodBar, RaporView } from "@/components/stok/rapor/RaporView";
import type { Report } from "@/components/stok/rapor/types";
import { StokHead } from "@/components/stok/StokHead";
import { Card, EmptyState } from "@/components/ui";
import { loadErrorText } from "@/lib/errors";
import { dayKey } from "@/lib/format";
import { requireStokManager } from "@/lib/stok/guard";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Stok raporu" };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  await requireStokManager();
  const sp = await searchParams;
  const period = resolvePeriod({ donem: one(sp.donem), bas: one(sp.bas), bit: one(sp.bit) }, dayKey(new Date()));

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("stock_report", { p_from: period.from, p_to: period.to });

  return (
    <>
      <StokHead
        title="Stok raporu"
        sub="Alış, satış ve kâr"
        actions={
          <a className="btn btn-ghost btn-sm" href={exportHref(period)} download>
            Excel (CSV) indir
          </a>
        }
      />
      <PeriodBar period={period} />
      {error ? (
        <Card>
          <EmptyState title="Rapor yüklenemedi">{loadErrorText(error)}</EmptyState>
        </Card>
      ) : (
        <RaporView report={data as unknown as Report} period={period} />
      )}
    </>
  );
}
