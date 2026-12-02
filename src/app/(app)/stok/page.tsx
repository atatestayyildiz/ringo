import Link from "next/link";
import { StokWorkspace, type CatLink } from "@/components/stok/liste/StokWorkspace";
import { StokHead } from "@/components/stok/StokHead";
import type { CategoryRow, ProductRow, StockItem, Summary } from "@/components/stok/liste/types";
import "@/components/stok/liste/liste.css";
import { ButtonLink, Card, EmptyState } from "@/components/ui";
import { loadErrorText } from "@/lib/errors";
import { formatTL, formatTLSigned } from "@/lib/stok/format";
import { requireStokManager } from "@/lib/stok/guard";
import type { FieldDef } from "@/lib/stok/attrs";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Stok" };

const PAGE_SIZE = 100;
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

  const stats = (summary: Summary | null) => (
    <div className="stk-kpis sl-kpis">
      <div className="stk-kpi">
        <span>Stoktaki cihaz</span>
        <strong>{summary ? summary.units_in_stock : "-"}</strong>
      </div>
      <div className="stk-kpi">
        <span>Stok değeri</span>
        <strong>{summary ? formatTL(summary.stock_value) : "-"}</strong>
      </div>
      <div className="stk-kpi">
        <span>Bu ay kâr</span>
        <strong>{summary ? formatTLSigned(summary.month_profit) : "-"}</strong>
      </div>
    </div>
  );

  const actions = (summary: Summary | null) => (
    <>
      {stats(summary)}
      <ButtonLink href="/stok/alis" variant="brand">
        Alış yap
      </ButtonLink>
      <ButtonLink href="/stok/satis" variant="ink">
        Satış yap
      </ButtonLink>
    </>
  );
  const sub = undefined;

  if (catError) {
    return (
      <>
        <StokHead title="Stok" sub={sub} actions={actions(null)} />
        <Card>
          <p>{loadErrorText(catError)}</p>
        </Card>
      </>
    );
  }

  if (categories.length === 0) {
    return (
      <>
        <StokHead title="Stok" sub={sub} actions={actions(null)} />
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

  const [summaryRes, listRes, productsRes, fieldsRes, unitsRes, qtyRes] = await Promise.all([
    supabase.rpc("stock_summary"),
    tab === "stok"
      ? supabase.rpc("stock_list_stock", {
          p_category: kat || undefined,
          p_limit: PAGE_SIZE,
          p_offset: (page - 1) * PAGE_SIZE,
        })
      : Promise.resolve(null),
    tab === "kartlar"
      ? supabase
          .from("stock_products")
          .select("id, category_id, brand, model, attrs, is_active, qty_on_hand")
          .order("brand_norm")
          .order("model_norm")
          .limit(1000)
      : Promise.resolve(null),
    tab === "kartlar"
      ? supabase
          .from("stock_category_fields")
          .select("id, category_id, key, label, type, options, required, level, sort, is_active")
          .eq("is_active", true)
          .order("sort")
      : Promise.resolve(null),
    // Kategori sayıları (Stoktakiler): stoktaki cihaz satırları ve adetli ürünler
    tab === "stok"
      ? supabase.from("stock_units").select("product:stock_products!inner(category_id)").eq("status", "in_stock").limit(5000)
      : Promise.resolve(null),
    tab === "stok"
      ? supabase.from("stock_products").select("category_id").gt("qty_on_hand", 0).limit(2000)
      : Promise.resolve(null),
  ]);

  const summary = (summaryRes.error ? null : summaryRes.data) as Summary | null;

  // Stoktakiler
  const listData = listRes && !listRes.error ? (listRes.data as { total: number; items: StockItem[] } | null) : null;
  const items = listData?.items ?? [];
  const total = Number(listData?.total ?? 0);
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // Stok kartları: tüm kartlar yüklenir; kategori süzgeci burada uygulanır, sayılar tüm kartlardan çıkar
  const allProducts = (productsRes && !productsRes.error ? (productsRes.data ?? []) : []) as ProductRow[];
  const products = kat ? allProducts.filter((p) => p.category_id === kat) : allProducts;

  const counts = new Map<string, number>();
  let countsOk = false;
  if (tab === "kartlar" && productsRes && !productsRes.error) {
    countsOk = true;
    for (const p of allProducts) counts.set(p.category_id, (counts.get(p.category_id) ?? 0) + 1);
  } else if (tab === "stok" && unitsRes && !unitsRes.error && qtyRes && !qtyRes.error) {
    countsOk = true;
    const qtyCats = new Set(categories.filter((c) => c.tracking === "qty").map((c) => c.id));
    for (const u of (unitsRes.data ?? []) as unknown as { product: { category_id: string } | { category_id: string }[] | null }[]) {
      const pr = Array.isArray(u.product) ? u.product[0] : u.product;
      if (pr) counts.set(pr.category_id, (counts.get(pr.category_id) ?? 0) + 1);
    }
    for (const p of (qtyRes.data ?? []) as { category_id: string }[]) {
      if (qtyCats.has(p.category_id)) counts.set(p.category_id, (counts.get(p.category_id) ?? 0) + 1);
    }
  }
  const catLinks: CatLink[] = activeCats.map((c) => ({
    id: c.id,
    name: c.name,
    count: countsOk ? (counts.get(c.id) ?? 0) : null,
    href: href({ kat: c.id, sayfa: 1 }),
  }));
  const allCount = countsOk ? [...counts.values()].reduce((a, b) => a + b, 0) : null;

  return (
    <>
      <StokHead title="Stok" sub={sub} actions={actions(summary)} />
      <StokWorkspace
        tab={tab}
        kat={kat}
        catLinks={catLinks}
        allHref={href({ kat: "", sayfa: 1 })}
        allCount={allCount}
        tabHrefs={{ stok: href({ sekme: "stok", sayfa: 1 }), kartlar: href({ sekme: "kartlar", sayfa: 1 }) }}
        items={items}
        total={total}
        page={page}
        pageCount={pageCount}
        prevHref={page > 1 ? href({ sayfa: page - 1 }) : null}
        nextHref={page < pageCount ? href({ sayfa: page + 1 }) : null}
        listError={tab === "stok" && !listData ? loadErrorText(listRes?.error) : undefined}
        products={products}
        categories={categories}
        fields={(fieldsRes?.data ?? []) as FieldDef[]}
        defaultCategoryId={kat && activeCats.some((c) => c.id === kat) ? kat : (activeCats[0]?.id ?? "")}
        productsError={tab === "kartlar" && (!productsRes || productsRes.error) ? loadErrorText(productsRes?.error) : undefined}
      />
    </>
  );
}
