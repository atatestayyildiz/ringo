"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatDay, formatTL } from "@/lib/stok/format";
import { loadCustomerStokAction } from "./actions";
import { isEmptyHistory, type CustomerHistory } from "./shared";
import "./musteri.css";

/**
 * Müşteri kartı "Stok" bloğu. Yalnız yöneticiye render edilmelidir (üst bileşen `viewer.isManager` ile kapılar);
 * action da yönetici kontrolü yapar. Veri blok açılınca yüklenir.
 */
export function CustomerStokBlock({ customerId }: { customerId: string }) {
  const [state, setState] = useState<
    { s: "loading" } | { s: "error"; msg: string } | { s: "ready"; h: CustomerHistory }
  >({ s: "loading" });

  useEffect(() => {
    let alive = true;
    loadCustomerStokAction(customerId).then((r) => {
      if (!alive) return;
      setState(r.ok ? { s: "ready", h: r.history } : { s: "error", msg: r.error });
    });
    return () => {
      alive = false;
    };
  }, [customerId]);

  const buyHref = `/stok/alis?kaynak=hat&musteri=${encodeURIComponent(customerId)}`;

  return (
    <div className="ms-block" data-testid="customer-stok">
      <div className="ms-head">
        <h3>Stok</h3>
        <Link prefetch={false} className="btn btn-brand btn-sm" href={buyHref}>
          Hattından cihaz al
        </Link>
      </div>
      {state.s === "loading" ? <p className="ms-muted">Yükleniyor</p> : null}
      {state.s === "error" ? (
        <p className="ms-muted" role="alert">
          {state.msg}
        </p>
      ) : null}
      {state.s === "ready" && isEmptyHistory(state.h) ? (
        <p className="ms-muted">Bu müşteriden alınan ya da ona satılan cihaz yok.</p>
      ) : null}
      {state.s === "ready" && state.h.purchases.length > 0 ? (
        <>
          <h4>Hattından gelen cihazlar</h4>
          <ul className="ms-list" aria-label="Hattından gelen cihazlar">
            {state.h.purchases.flatMap((p) =>
              p.units.map((u) => (
                <li key={`${p.purchase_id}-${u.unit_id}`}>
                  <Link prefetch={false} href={`/stok/cihaz/${u.unit_id}`}>
                    <b>
                      {u.brand} {u.model}
                    </b>
                    <small>
                      {u.serial ?? "-"}, {formatDay(p.purchased_on)}
                    </small>
                    <small>
                      Verilen {p.payment_method === "card" ? "kart" : "nakit"} {formatTL(u.unit_cost)}
                      {u.unit_status === "sold"
                        ? `. Satıldı: ${u.sold_to ?? "-"}, ${formatTL(u.sold_price)}`
                        : u.unit_status === "in_stock"
                          ? ". Stokta"
                          : ""}
                    </small>
                  </Link>
                </li>
              )),
            )}
          </ul>
        </>
      ) : null}
      {state.s === "ready" && state.h.sales.length > 0 ? (
        <>
          <h4>Bu müşteriye satılanlar</h4>
          <ul className="ms-list" aria-label="Müşteriye satılanlar">
            {state.h.sales.map((s) => (
              <li key={s.sale_id}>
                <div>
                  <b>{formatTL(s.total)}</b>
                  <small>{formatDay(s.sold_on)}</small>
                  {s.lines.map((l, i) => (
                    <small key={i}>
                      {l.brand} {l.model}
                      {l.serial ? `, ${l.serial}` : l.qty > 1 ? `, ${l.qty} adet` : ""}
                    </small>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}
