import Link from "next/link";
import { ProductsPanel } from "@/components/stok/liste/ProductsPanel";
import { StockList } from "@/components/stok/liste/StockList";
import type { CategoryRow, ProductRow, StockItem, Summary } from "@/components/stok/liste/types";
import "@/components/stok/liste/liste.css";
import { ButtonLink, Card, EmptyState } from "@/components/ui";
import { loadErrorText } from "@/lib/errors";
import { sourceLabel, formatTL, formatTLSigned } from "@/lib/stok/format";
import { requireStokManager } from "@/lib/stok/guard";
import type { FieldDef } from "@/lib/stok/attrs";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Stok" };

const PAGE_SIZE = 30;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  await requireStokManager();
  const sp = await searchParams;
  const tab = one(sp.sekme) === "kartlar" ? "kartlar" : "stok";
  const page = Math.max(1, Number.parseInt(one(sp.sayfa), 10) || 1);

  const supabase = await createClient();
  const { data: catData, error: catError } = await supabase
    .from("stock_categories")
    .select("id, name, tracking, sort, is_active")
    .order("sort")
    .order("name");
  const categories = (catData ?? []) as CategoryRow[];
  const activeCats = categories.filter((c) => c.is_active);
  const kat = UUID.test(one(sp.kat)) && categories.some((c) => c.id === one(sp.kat)) ? one(sp.kat) : "";

  const href = (patch: { sekme?: string; kat?: string; sayfa?: number }) => {
    const u = new URLSearchParams();
    const sekme = patch.sekme ?? tab;
    const k = patch.kat ?? kat;
    if (sekme === "kartlar") u.set("sekme", "kartlar");
    if (k) u.set("kat", k);
    if (patch.sayfa && patch.sayfa > 1) u.set("sayfa", String(patch.sayfa));
    const s = u.toString();
    return s ? `/stok?${s}` : "/stok";
  };

  const head = (
    <>
      <div className="page-head sk-head">
        <div>
          <h1>Stok</h1>
          <p>Elinizden geçen cihazlar: ne geldi, kaça alındı, kime satıldı.</p>
        </div>
        <div className="sk-actions">
          <ButtonLink href="/stok/alis" variant="brand">
            Alış yap
          </ButtonLink>
          <ButtonLink href="/stok/satis" variant="ink">
            Satış yap
          </ButtonLink>
        </div>
      </div>
      <div className="sk-links">
        <ButtonLink href="/stok/islemler" variant="soft" size="sm">
          İşlemler
        </ButtonLink>
        <ButtonLink href="/stok/rapor" variant="soft" size="sm">
          Rapor
        </ButtonLink>
        <ButtonLink href="/stok/ayarlar" variant="soft" size="sm">
          Ayarlar
        </ButtonLink>
        <ButtonLink href="/stok/cariler" variant="soft" size="sm">
          Cariler
        </ButtonLink>
      </div>
    </>
  );

  if (catError) {
    return (
      <>
        {head}
        <Card>
          <p>{loadErrorText(catError)}</p>
        </Card>
      </>
    );
  }

  if (categories.length === 0) {
    return (
      <>
        {head}
        <Card>
          <EmptyState
            title="Henüz kategori yok"
            action={
              <Link prefetch={false} href="/stok/ayarlar" className="btn btn-brand">
                Stok ayarlarına git
              </Link>
            }
          >
            Önce Stok ayarlarından kategori ekleyin.
          </EmptyState>
        </Card>
      </>
    );
  }

  const [summaryRes, listRes, productsRes, fieldsRes] = await Promise.all([
    supabase.rpc("stock_summary"),
    tab === "stok"
      ? supabase.rpc("stock_list_stock", {
          p_category: kat || undefined,
          p_limit: PAGE_SIZE,
          p_offset: (page - 1) * PAGE_SIZE,
        })
      : Promise.resolve(null),
    tab === "kartlar"
      ? (() => {
          const q = supabase
            .from("stock_products")
            .select("id, category_id, brand, model, attrs, is_active, qty_on_hand")
            .order("brand_norm")
            .order("model_norm")
            .limit(500);
          return kat ? q.eq("category_id", kat) : q;
        })()
      : Promise.resolve(null),
    tab === "kartlar"
      ? supabase
          .from("stock_category_fields")
          .select("id, category_id, key, label, type, options, required, level, sort, is_active")
          .eq("is_active", true)
          .order("sort")
      : Promise.resolve(null),
  ]);

  const summary = (summaryRes.error ? null : summaryRes.data) as Summary | null;

  // Stoktakiler
  const listData = listRes && !listRes.error ? (listRes.data as { total: number; items: StockItem[] } | null) : null;
  const items = listData?.items ?? [];
  const total = Number(listData?.total ?? 0);
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // Kaynak: cihazın son alışı (hat ya da tedarikçi adı)
  const sources: Record<string, string> = {};
  const unitIds = items.filter((i) => i.kind === "unit" && i.unit_id).map((i) => i.unit_id as string);
  if (unitIds.length) {
    const { data: units } = await supabase.from("stock_units").select("id, last_purchase_id").in("id", unitIds);
    const purchaseIds = [...new Set((units ?? []).map((u) => u.last_purchase_id).filter((x): x is string => !!x))];
    const { data: purchases } = purchaseIds.length
      ? await supabase.from("stock_purchases").select("id, source, party_id").in("id", purchaseIds)
      : { data: [] };
    const partyIds = [...new Set((purchases ?? []).map((p) => p.party_id).filter((x): x is string => !!x))];
    const { data: parties } = partyIds.length
      ? await supabase.from("stock_parties").select("id, name").in("id", partyIds)
      : { data: [] };
    const partyName = new Map((parties ?? []).map((p) => [p.id, p.name]));
    const purchaseMap = new Map((purchases ?? []).map((p) => [p.id, p]));
    for (const u of units ?? []) {
      const p = u.last_purchase_id ? purchaseMap.get(u.last_purchase_id) : undefined;
      if (p) sources[u.id] = sourceLabel(p.source, p.party_id ? partyName.get(p.party_id) : null);
    }
  }

  const loadFailed = tab === "stok" ? !listData : !productsRes || !!productsRes.error;

  return (
    <>
      {head}

      <div className="sk-stats">
        <div className="sk-stat">
          <b>{summary ? summary.units_in_stock : "-"}</b>
          <span>Stoktaki cihaz</span>
          {summary && summary.qty_in_stock > 0 ? <em>+ {summary.qty_in_stock} adetli ürün</em> : null}
        </div>
        <div className="sk-stat">
          <b>{summary ? formatTL(summary.stock_value) : "-"}</b>
          <span>Stok değeri</span>
        </div>
        <div className="sk-stat">
          <b>{summary ? formatTLSigned(summary.month_profit) : "-"}</b>
          <span>Bu ay kâr</span>
        </div>
      </div>

      <form className="sk-search" role="search" action="/stok/sorgu" method="get">
        <input
          className="input"
          type="search"
          name="q"
          minLength={2}
          required
          placeholder="IMEI, ad veya telefon ara"
          aria-label="IMEI, ad veya telefon ara"
          enterKeyHint="search"
        />
        <button type="submit" className="btn btn-soft">
          Ara
        </button>
      </form>

      <div className="sk-tabs" role="navigation" aria-label="Stok bölümleri">
        <Link prefetch={false} className="sk-tab" href={href({ sekme: "stok", sayfa: 1 })} aria-current={tab === "stok" ? "page" : undefined}>
          Stoktakiler
        </Link>
        <Link prefetch={false} className="sk-tab" href={href({ sekme: "kartlar", sayfa: 1 })} aria-current={tab === "kartlar" ? "page" : undefined}>
          Stok kartları
        </Link>
      </div>

      <div className="sk-pills" role="navigation" aria-label="Kategori süzgeci">
        <Link prefetch={false} className="sk-pill" href={href({ kat: "", sayfa: 1 })} aria-current={kat === "" ? "true" : undefined}>
          Tümü
        </Link>
        {activeCats.map((c) => (
          <Link
            prefetch={false}
            key={c.id}
            className="sk-pill"
            href={href({ kat: c.id, sayfa: 1 })}
            aria-current={kat === c.id ? "true" : undefined}
          >
            {c.name}
          </Link>
        ))}
      </div>

      <Card>
        {loadFailed ? (
          <p>{loadErrorText(tab === "stok" ? listRes?.error : productsRes?.error)}</p>
        ) : tab === "stok" ? (
          items.length === 0 ? (
            <EmptyState
              title="Henüz stokta ürün yok"
              action={
                <Link prefetch={false} href="/stok/alis" className="btn btn-brand">
                  Alış yap
                </Link>
              }
            >
              {kat ? "Bu kategoride stokta ürün yok." : "Alış yaptığınızda cihazlar burada görünür."}
            </EmptyState>
          ) : (
            <>
              <StockList items={items} sources={sources} />
              {pageCount > 1 ? (
                <nav className="sk-pager" aria-label="Sayfalar">
                  <span>
                    {total} kayıt, sayfa {page} / {pageCount}
                  </span>
                  <span className="sk-pager-links">
                    {page > 1 ? (
                      <Link prefetch={false} className="btn btn-soft btn-sm" href={href({ sayfa: page - 1 })}>
                        Önceki
                      </Link>
                    ) : null}
                    {page < pageCount ? (
                      <Link prefetch={false} className="btn btn-soft btn-sm" href={href({ sayfa: page + 1 })}>
                        Sonraki
                      </Link>
                    ) : null}
                  </span>
                </nav>
              ) : null}
            </>
          )
        ) : (
          <ProductsPanel
            products={(productsRes?.data ?? []) as ProductRow[]}
            categories={categories}
            fields={(fieldsRes?.data ?? []) as FieldDef[]}
            defaultCategoryId={kat && activeCats.some((c) => c.id === kat) ? kat : (activeCats[0]?.id ?? "")}
          />
        )}
      </Card>
    </>
  );
}
