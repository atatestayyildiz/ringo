import Link from "next/link";
import { formatDay, formatTL } from "@/lib/stok/format";
import type { StockItem } from "./types";
import "./liste.css";

/** Stoktakiler: IMEI/seri takipli cihaz satırları ve adetli ürünler. Cihaz satırı cihaz geçmişine bağlanır. */
export function StockList({ items, sources }: { items: StockItem[]; sources: Record<string, string> }) {
  return (
    <>
      <div className="sk-colhead" aria-hidden="true">
        <span>Ürün</span>
        <span>IMEI / seri</span>
        <span>Kategori</span>
        <span>Maliyet</span>
        <span>Alış tarihi</span>
        <span>Kaynak</span>
      </div>
      <ul className="sk-list" aria-label="Stoktaki ürünler">
        {items.map((it) => {
          const key = it.kind === "unit" ? (it.unit_id ?? it.product_id) : `q-${it.product_id}`;
          const inner =
            it.kind === "unit" ? (
              <>
                <span className="sk-main">
                  <b>
                    {it.brand} {it.model}
                  </b>
                </span>
                <span className="sk-cell sk-mono">
                  <small>IMEI / seri</small>
                  {it.serial}
                </span>
                <span className="sk-cell">
                  <small>Kategori</small>
                  {it.category}
                </span>
                <span className="sk-cell">
                  <small>Maliyet</small>
                  {formatTL(it.cost)}
                </span>
                <span className="sk-cell">
                  <small>Alış tarihi</small>
                  {formatDay(it.purchased_on) || "-"}
                </span>
                <span className="sk-cell">
                  <small>Kaynak</small>
                  {(it.unit_id && sources[it.unit_id]) || "-"}
                </span>
              </>
            ) : (
              <>
                <span className="sk-main">
                  <b>
                    {it.brand} {it.model}
                  </b>
                </span>
                <span className="sk-cell">
                  <small>Adet</small>
                  {it.qty} adet
                </span>
                <span className="sk-cell">
                  <small>Kategori</small>
                  {it.category}
                </span>
                <span className="sk-cell">
                  <small>Ortalama maliyet</small>
                  {formatTL(it.avg_cost)}
                </span>
                <span className="sk-cell" />
                <span className="sk-cell" />
              </>
            );
          return (
            <li key={key}>
              {it.kind === "unit" && it.unit_id ? (
                <Link prefetch={false} href={`/stok/cihaz/${it.unit_id}`} className="sk-row">
                  {inner}
                </Link>
              ) : (
                <div className="sk-row sk-row-static">{inner}</div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
