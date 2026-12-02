"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { BottomSheet } from "@/components/shell/BottomSheet";
import { EmptyState } from "@/components/ui";
import type { FieldDef } from "@/lib/stok/attrs";
import { ProductsPanel } from "./ProductsPanel";
import { StockList } from "./StockList";
import type { CategoryRow, ProductRow, StockItem } from "./types";
import "./liste.css";

export type CatLink = { id: string; name: string; count: number | null; href: string };

type Props = {
  tab: "stok" | "kartlar";
  kat: string;
  catLinks: CatLink[];
  allHref: string;
  allCount: number | null;
  tabHrefs: { stok: string; kartlar: string };
  // Stoktakiler
  items: StockItem[];
  total: number;
  page: number;
  pageCount: number;
  prevHref: string | null;
  nextHref: string | null;
  listError?: string;
  // Stok kartları
  products: ProductRow[];
  categories: CategoryRow[];
  fields: FieldDef[];
  defaultCategoryId: string;
  productsError?: string;
};

/** Stok ana çalışma alanı: sol bölme (arama, görünüm, kategori, süzgeç) + ana tablo bölmesi. */
export function StokWorkspace(p: Props) {
  const [q, setQ] = useState("");
  const [catSheet, setCatSheet] = useState(false);
  const [brandF, setBrandF] = useState("");
  const [statusF, setStatusF] = useState<"" | "active" | "passive">("");
  const brands = useMemo(
    () => [...new Set(p.products.map((x) => x.brand))].sort((a, b) => a.localeCompare(b, "tr")),
    [p.products],
  );
  const isStok = p.tab === "stok";
  const curCat = p.catLinks.find((c) => c.id === p.kat);

  return (
    <div className="stk-ws-side sl-ws">
      <aside className="stk-pane stk-fill sl-side" aria-label="Süzgeçler">
        <form className="sl-search" role="search" action="/stok/sorgu" method="get">
          <input
            className="input"
            type="search"
            name="q"
            minLength={2}
            required
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="IMEI, ad veya telefon ara"
            aria-label="IMEI, ad veya telefon ara"
            enterKeyHint="search"
          />
          <p className="sl-hint">Yazdıkça liste süzülür. Enter tüm kayıtlarda arar.</p>
        </form>

        <div className="sl-seg" role="navigation" aria-label="Stok bölümleri">
          <Link prefetch={false} href={p.tabHrefs.stok} aria-current={isStok ? "page" : undefined}>
            Stoktakiler
          </Link>
          <Link prefetch={false} href={p.tabHrefs.kartlar} aria-current={!isStok ? "page" : undefined}>
            Stok kartları
          </Link>
        </div>

        {/* mobil: çok sayıda kategori hapı yerine tek süzgeç düğmesi + alt sayfa */}
        <button
          type="button"
          className="sl-catbtn"
          aria-haspopup="dialog"
          aria-expanded={catSheet}
          onClick={() => setCatSheet(true)}
        >
          <span>Kategori</span>
          <b>{curCat ? curCat.name : "Tümü"}</b>
          {p.kat !== "" ? <i className="sl-catbtn-badge">1</i> : null}
        </button>
        <BottomSheet open={catSheet} onClose={() => setCatSheet(false)} title="Kategori">
          <Link
            prefetch={false}
            href={p.allHref}
            className="bsheet-item"
            aria-current={p.kat === "" ? "true" : undefined}
            onClick={() => setCatSheet(false)}
          >
            Tümü
            {p.allCount !== null ? <em>{p.allCount}</em> : null}
          </Link>
          {p.catLinks.map((c) => (
            <Link
              key={c.id}
              prefetch={false}
              href={c.href}
              className="bsheet-item"
              aria-current={p.kat === c.id ? "true" : undefined}
              onClick={() => setCatSheet(false)}
            >
              {c.name}
              {c.count !== null ? <em>{c.count}</em> : null}
            </Link>
          ))}
        </BottomSheet>

        <div className="stk-scroll sl-cats-wrap">
          <nav className="sl-cats" aria-label="Kategori süzgeci">
            <Link prefetch={false} href={p.allHref} aria-current={p.kat === "" ? "true" : undefined}>
              <span>Tümü</span>
              {p.allCount !== null ? <em>{p.allCount}</em> : null}
            </Link>
            {p.catLinks.map((c) => (
              <Link key={c.id} prefetch={false} href={c.href} aria-current={p.kat === c.id ? "true" : undefined}>
                <span>{c.name}</span>
                {c.count !== null ? <em>{c.count}</em> : null}
              </Link>
            ))}
          </nav>
        </div>

        {!isStok ? (
          <div className="sl-filters">
            <select
              className="input"
              value={brandF}
              aria-label="Marka süzgeci"
              onChange={(e) => setBrandF(e.target.value)}
            >
              <option value="">Tüm markalar</option>
              {brands.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
            <select
              className="input"
              value={statusF}
              aria-label="Durum süzgeci"
              onChange={(e) => setStatusF(e.target.value as "" | "active" | "passive")}
            >
              <option value="">Aktif ve pasif</option>
              <option value="active">Yalnız aktif</option>
              <option value="passive">Yalnız pasif</option>
            </select>
          </div>
        ) : null}
      </aside>

      <section className="stk-pane stk-fill sl-main" aria-label={isStok ? "Stoktakiler" : "Stok kartları"}>
        {isStok ? (
          p.listError ? (
            <p>{p.listError}</p>
          ) : p.items.length === 0 ? (
            <EmptyState
              title="Henüz stokta ürün yok"
              action={
                <Link prefetch={false} href="/stok/alis" className="btn btn-brand">
                  Alış yap
                </Link>
              }
            >
              {p.kat ? "Bu kategoride stokta ürün yok." : "Alış yaptığınızda cihazlar burada görünür."}
            </EmptyState>
          ) : (
            <>
              <div className="stk-scroll">
                <StockList items={p.items} q={q} />
              </div>
              <nav className="sl-pager" aria-label="Sayfalar">
                <span>
                  {p.total} kayıt{p.pageCount > 1 ? `, sayfa ${p.page} / ${p.pageCount}` : ""}
                </span>
                <span className="sl-pager-links">
                  {p.prevHref ? (
                    <Link prefetch={false} className="btn btn-soft btn-sm" href={p.prevHref}>
                      Önceki
                    </Link>
                  ) : null}
                  {p.nextHref ? (
                    <Link prefetch={false} className="btn btn-soft btn-sm" href={p.nextHref}>
                      Sonraki
                    </Link>
                  ) : null}
                </span>
              </nav>
            </>
          )
        ) : p.productsError ? (
          <p>{p.productsError}</p>
        ) : (
          <ProductsPanel
            key={`${q}|${brandF}|${statusF}`}
            products={p.products}
            categories={p.categories}
            fields={p.fields}
            defaultCategoryId={p.defaultCategoryId}
            q={q}
            brandF={brandF}
            statusF={statusF}
          />
        )}
      </section>
    </div>
  );
}
