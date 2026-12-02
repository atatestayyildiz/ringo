import Link from "next/link";
import { SatisForm } from "@/components/stok/satis/SatisForm";
import type { CategoryOpt, PartyOpt, StockItem } from "@/components/stok/satis/shared";
import "@/components/stok/satis/satis.css";
import { Card, EmptyState } from "@/components/ui";
import { loadErrorText } from "@/lib/errors";
import { requireStokManager } from "@/lib/stok/guard";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Satış yap" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE = 200;
const MAX_PAGES = 5;

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  await requireStokManager();
  const sp = await searchParams;
  const cihaz = UUID.test(one(sp.cihaz)) ? one(sp.cihaz) : "";
  const supabase = await createClient();

  const items: StockItem[] = [];
  let loadError: { code?: string | null; message?: string | null } | null = null;
  for (let i = 0; i < MAX_PAGES; i++) {
    const { data, error } = await supabase.rpc("stock_list_stock", {
      p_limit: PAGE,
      p_offset: i * PAGE,
    });
    if (error) {
      loadError = error;
      break;
    }
    const r = data as unknown as { total: number; items: StockItem[] };
    items.push(...(r?.items ?? []));
    if (items.length >= Number(r?.total ?? 0) || (r?.items ?? []).length < PAGE) break;
  }

  const [{ data: cats }, { data: parties }] = await Promise.all([
    supabase.from("stock_categories").select("id, name").order("sort").order("name"),
    supabase.from("stock_parties").select("id, kind, name, phone").eq("is_active", true).order("name_norm").limit(500),
  ]);

  if (loadError) {
    console.error("[stok/satis] okunamadı:", loadError.code ?? loadError.message);
    return (
      <>
        <div className="page-head">
          <h1>Satış yap</h1>
        </div>
        <Card>
          <EmptyState title="Stok yüklenemedi">{loadErrorText(loadError)}</EmptyState>
        </Card>
      </>
    );
  }

  const initial = cihaz ? (items.find((x) => x.unit_id === cihaz) ?? null) : null;

  return (
    <>
      <div className="page-head">
        <h1>Satış yap</h1>
        <p>
          Cihazı IMEI ile yazın ya da stoktan seçin, fiyatı girin.{" "}
          <Link prefetch={false} href="/stok">
            Stoka dön
          </Link>
        </p>
      </div>
      <SatisForm
        stock={items}
        categories={(cats ?? []) as CategoryOpt[]}
        parties={(parties ?? []) as PartyOpt[]}
        initial={initial}
        initialMissing={Boolean(cihaz) && !initial}
      />
    </>
  );
}
