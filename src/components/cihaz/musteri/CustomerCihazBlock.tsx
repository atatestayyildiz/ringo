"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { loadCustomerDevicesAction, type CustomerDeviceRow } from "./actions";
import "./musteri.css";

const OPERATOR: Record<string, string> = { VF: "Vodafone", TC: "Turkcell", TT: "Türk Telekom" };

function day(iso: string | null): string {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}.${m}.${y}`;
}

function statusTag(r: CustomerDeviceRow): { k: string; text: string } {
  if (r.status === "arrived") return { k: "ok", text: `Geldi ${day(r.arrived_on)}` };
  if (r.status === "cancelled") return { k: "off", text: "İptal" };
  if (r.is_overdue) return { k: "late", text: `Gecikti, ${r.days_waiting ?? 0} gündür bekliyor` };
  return { k: "wait", text: `${r.days_waiting ?? 0} gündür bekliyor` };
}

/** Müşteri kartı "Cihaz talepleri" bloğu. Kartı görebilen herkes görür; veri blok açılınca yüklenir. */
export function CustomerCihazBlock({ customerId }: { customerId: string }) {
  const [state, setState] = useState<
    { s: "loading" } | { s: "error"; msg: string } | { s: "ready"; rows: CustomerDeviceRow[] }
  >({ s: "loading" });

  useEffect(() => {
    let alive = true;
    loadCustomerDevicesAction(customerId).then((r) => {
      if (!alive) return;
      setState(r.ok ? { s: "ready", rows: r.rows } : { s: "error", msg: r.error });
    });
    return () => {
      alive = false;
    };
  }, [customerId]);

  return (
    <div className="ms-block" data-testid="customer-cihaz">
      <div className="ms-head">
        <h3>Cihaz talepleri</h3>
        <Link prefetch={false} className="btn btn-brand btn-sm" href={`/cihazlar?yeni=${encodeURIComponent(customerId)}`}>
          Cihaz talebi aç
        </Link>
      </div>
      {state.s === "loading" ? <p className="ms-muted">Yükleniyor</p> : null}
      {state.s === "error" ? (
        <p className="ms-muted" role="alert">
          {state.msg}
        </p>
      ) : null}
      {state.s === "ready" && state.rows.length === 0 ? (
        <p className="ms-muted">Bu müşteri için cihaz talebi yok.</p>
      ) : null}
      {state.s === "ready" && state.rows.length > 0 ? (
        <ul className="ms-list" aria-label="Cihaz talepleri">
          {state.rows.map((r) => {
            const tag = statusTag(r);
            return (
              <li key={r.id}>
                <div>
                  <b>
                    {r.brand} {r.model}
                  </b>
                  <small>
                    {r.imei ? `IMEI ${r.imei}` : "IMEI bekleniyor"} · {r.dealer_name} · {OPERATOR[r.operator] ?? r.operator} ·{" "}
                    <span className="ms-nw">{day(r.requested_on)}</span>
                  </small>
                  <span className="ms-tag" data-k={tag.k}>
                    {tag.text}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
