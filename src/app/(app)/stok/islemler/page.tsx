import { IslemList, type Summary } from "@/components/stok/islemler/IslemList";
import { parseCustomRange, parseKind, parseOpenRef, parsePeriod, periodRange, summaryRange, type TxItem } from "@/components/stok/islemler/shared";
import "@/components/stok/liste/liste.css";
import "@/components/stok/islemler/islemler.css";
import { StokHead } from "@/components/stok/StokHead";
import { Card } from "@/components/ui";
import { loadErrorText } from "@/lib/errors";
import { requireStokManager } from "@/lib/stok/guard";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Stok işlemleri" };

const PAGE_SIZE = 30;

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  await requireStokManager();
  const sp = await searchParams;
  const turRaw = one(sp.tur);
  const kind = parseKind(turRaw);
  const custom = parseCustomRange(one(sp.bas), one(sp.bit));
  const periodRaw = parsePeriod(one(sp.donem));
  const period = periodRaw === "ozel" && !custom ? "tumu" : periodRaw;
  const page = Math.max(1, Number.parseInt(one(sp.sayfa), 10) || 1);
  const openRef = parseOpenRef(one(sp.ac));
  const { from, to } = periodRange(period, new Date(), custom);

  const supabase = await createClient();
  const sr = summaryRange(period, new Date(), custom);
  const [{ data, error }, rep] = await Promise.all([
    supabase.rpc("stock_list_transactions", {
      p_kind: kind ?? undefined,
      p_from: from ?? undefined,
      p_to: to ?? undefined,
      p_limit: PAGE_SIZE,
      p_offset: (page - 1) * PAGE_SIZE,
    }),
    supabase.rpc("stock_report", { p_from: sr.from, p_to: sr.to }),
  ]);
  const r = rep.error ? null : (rep.data as unknown as { purchase_total?: number; sale_total?: number; profit?: number } | null);
  const summary: Summary | null = r
    ? { purchase: Number(r.purchase_total ?? 0), sale: Number(r.sale_total ?? 0), profit: Number(r.profit ?? 0) }
    : null;

  if (error || !data) {
    console.error("[stok/islemler] okunamadı:", error?.code ?? error?.message);
    return (
      <>
        <StokHead title="İşlemler" />
        <Card>
          <p>{loadErrorText(error)}</p>
        </Card>
      </>
    );
  }

  const res = data as unknown as { total: number; items: TxItem[] };
  return (
    <IslemList
      items={res.items ?? []}
      total={Number(res.total ?? 0)}
      page={page}
      pageSize={PAGE_SIZE}
      tur={turRaw === "alis" || turRaw === "satis" ? turRaw : ""}
      donem={period}
      openRef={openRef}
      custom={custom}
      summary={summary}
    />
  );
}
