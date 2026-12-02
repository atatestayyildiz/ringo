"use client";

import Link from "next/link";
import { useState } from "react";
import { customerHistoryAction } from "@/app/(app)/stok/sorgu/actions";
import { Button } from "@/components/ui";
import { formatDay, formatTL } from "@/lib/stok/format";
import { openRefHref, paymentLabel } from "@/components/stok/islemler/shared";
import { statusLabel } from "@/components/stok/cihaz/shared";
import type { CustomerHistory } from "./shared";

const FAILED = "İşlem tamamlanamadı. Bağlantınızı kontrol edip tekrar deneyin.";

/** Müşteri satırında açılan stok geçmişi: hattından gelen cihazlar ve ona satılanlar. */
export function MusteriGecmis({ customerId, name }: { customerId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<CustomerHistory | null>(null);
  const [error, setError] = useState<string | undefined>();

  const toggle = async () => {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    if (history || busy) return;
    setBusy(true);
    setError(undefined);
    let res;
    try {
      res = await customerHistoryAction(customerId);
    } catch {
      res = { ok: false as const, error: FAILED };
    }
    setBusy(false);
    if (res.ok) setHistory(res.history);
    else setError(res.error);
  };

  return (
    <div className="sq-hist">
      <Button size="sm" variant="soft" aria-expanded={open} aria-label={`${name} stok geçmişi`} onClick={toggle}>
        {open ? "Gizle" : "Cihaz geçmişi"}
      </Button>
      {open ? (
        <div className="sq-hist-body">
          {busy ? <p className="sk-muted">Yükleniyor...</p> : null}
          {error ? (
            <div className="form-error" role="alert">
              {error}
            </div>
          ) : null}
          {history ? (
            <>
              <h4 className="sq-h4">Hattından gelen cihazlar</h4>
              {history.purchases.length === 0 ? (
                <p className="sk-muted">Bu müşterinin hattından cihaz alınmamış.</p>
              ) : (
                <ul className="sq-sub" aria-label="Hattından gelen cihazlar">
                  {history.purchases.map((pu) => (
                    <li key={pu.purchase_id} className={pu.status === "cancelled" ? "sq-cancelled" : undefined}>
                      <div className="sq-sub-top">
                        <Link prefetch={false} href={openRefHref("purchase", pu.purchase_id)}>
                          {formatDay(pu.purchased_on)}
                        </Link>
                        <span>
                          {formatTL(pu.total)}, {paymentLabel(pu.payment_method)}
                        </span>
                        {pu.status === "cancelled" ? <span className="ik-badge">İptal edildi</span> : null}
                      </div>
                      <ul className="sq-units">
                        {pu.units.map((u) => (
                          <li key={u.unit_id}>
                            <Link prefetch={false} href={`/stok/cihaz/${u.unit_id}`}>
                              {u.brand} {u.model}
                            </Link>
                            <span className="sk-mono">{u.serial}</span>
                            <span>Verilen: {formatTL(u.unit_cost)}</span>
                            <span>
                              {statusLabel(u.unit_status)}
                              {u.sold_to ? `, ${u.sold_to}${u.sold_price !== null ? ` (${formatTL(u.sold_price)})` : ""}` : ""}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              )}
              <h4 className="sq-h4">Ona satılanlar</h4>
              {history.sales.length === 0 ? (
                <p className="sk-muted">Bu müşteriye satış yapılmamış.</p>
              ) : (
                <ul className="sq-sub" aria-label="Ona satılanlar">
                  {history.sales.map((sa) => (
                    <li key={sa.sale_id} className={sa.status === "cancelled" ? "sq-cancelled" : undefined}>
                      <div className="sq-sub-top">
                        <Link prefetch={false} href={openRefHref("sale", sa.sale_id)}>
                          {formatDay(sa.sold_on)}
                        </Link>
                        <span>
                          {formatTL(sa.total)}, {paymentLabel(sa.payment_method)}
                        </span>
                        {sa.status === "cancelled" ? <span className="ik-badge">İptal edildi</span> : null}
                      </div>
                      <ul className="sq-units">
                        {sa.lines.map((l, i) => (
                          <li key={i}>
                            <span>
                              {l.brand} {l.model}
                            </span>
                            <span className="sk-mono">{l.serial ?? `${l.qty} adet`}</span>
                            <span>{formatTL(l.unit_price)}</span>
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
