import { IslemList } from "@/components/stok/islemler/IslemList";
import { parseKind, parseOpenRef, parsePeriod, periodRange, type TxItem } from "@/components/stok/islemler/shared";
import "@/components/stok/liste/liste.css";
import "@/components/stok/islemler/islemler.css";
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
  const period = parsePeriod(one(sp.donem));
  const page = Math.max(1, Number.parseInt(one(sp.sayfa), 10) || 1);
  const openRef = parseOpenRef(one(sp.ac));
  const { from, to } = periodRange(period);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("stock_list_transactions", {
    p_kind: kind ?? undefined,
    p_from: from ?? undefined,
    p_to: to ?? undefined,
    p_limit: PAGE_SIZE,
    p_offset: (page - 1) * PAGE_SIZE,
  });

  if (error || !data) {
    console.error("[stok/islemler] okunamadı:", error?.code ?? error?.message);
    return (
      <>
        <div className="page-head">
          <h1>İşlemler</h1>
        </div>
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
    />
  );
}
