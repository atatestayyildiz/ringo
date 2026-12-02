"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatDay, formatTL, sourceLabel } from "@/lib/stok/format";
import type { StockItem } from "./types";
import "./liste.css";

const tr = (v: string) => v.toLocaleLowerCase("tr").trim();

/** Stoktakiler tablosu: IMEI/seri takipli cihaz satırları ve adetli ürünler. Satır cihaz geçmişine bağlanır. */
export function StockList({ items, q }: { items: StockItem[]; q: string }) {
  const router = useRouter();
  const term = tr(q);
  const shown = term
    ? items.filter((it) =>
        tr(
          `${it.brand} ${it.model} ${it.serial ?? ""} ${it.serial2 ?? ""} ${it.category} ${sourceLabel(it.source, it.source_name)}`,
        ).includes(term),
      )
    : items;

  if (shown.length === 0) return <div className="stk-empty">Aramaya uyan kayıt yok. Enter ile tüm kayıtlarda ara.</div>;

  return (
    <table className="stk-table sl-table sl-units" aria-label="Stoktaki ürünler">
      <thead>
        <tr>
          <th>Ürün</th>
          <th>IMEI / seri</th>
          <th className="sl-hide-m">Kategori</th>
          <th className="sl-hide-m">Kaynak</th>
          <th className="sl-hide-m">Alış tarihi</th>
          <th className="num">Maliyet</th>
          <th aria-label="İşlem" />
        </tr>
      </thead>
      <tbody>
        {shown.map((it) => {
          const unit = it.kind === "unit" && it.unit_id;
          const key = unit ? it.unit_id! : `q-${it.product_id}`;
          const name = `${it.brand} ${it.model}`;
          return (
            <tr
              key={key}
              data-clickable={unit ? "true" : undefined}
              onClick={unit ? () => router.push(`/stok/cihaz/${it.unit_id}`) : undefined}
            >
              <td className="sl-name">
                {unit ? (
                  <Link prefetch={false} href={`/stok/cihaz/${it.unit_id}`} onClick={(e) => e.stopPropagation()}>
                    {name}
                  </Link>
                ) : (
                  <b>{name}</b>
                )}
              </td>
              <td className="sl-mono">{it.kind === "unit" ? it.serial : `${it.qty} adet`}</td>
              <td className="sl-hide-m">{it.category}</td>
              <td className="sl-hide-m">{it.kind === "unit" ? sourceLabel(it.source, it.source_name) || "-" : "-"}</td>
              <td className="sl-hide-m">{it.kind === "unit" ? formatDay(it.purchased_on) || "-" : "-"}</td>
              <td className="num">{formatTL(it.kind === "unit" ? it.cost : it.avg_cost)}</td>
              <td className="num">
                {unit ? (
                  <Link
                    prefetch={false}
                    className="sl-sell"
                    href={`/stok/satis?cihaz=${it.unit_id}`}
                    aria-label={`${name} sat`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    Sat
                  </Link>
                ) : null}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
