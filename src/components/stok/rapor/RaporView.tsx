import Link from "next/link";
import { formatDay, formatTL, formatTLSigned, sourceLabel } from "@/lib/stok/format";
import { PERIOD_LABEL, type Period, type PeriodKey } from "./period";
import type { Report } from "./types";
import "./rapor.css";

const KEYS: PeriodKey[] = ["bu-ay", "gecen-ay", "son-30", "bu-yil"];

function neg(v: number | string): boolean {
  return Number(v) < 0;
}

function pct(part: number | string, whole: number): number {
  return whole > 0 ? Math.max(0, Math.min(100, (Number(part) / whole) * 100)) : 0;
}

export function exportHref(p: Period): string {
  const u = new URLSearchParams({ bas: p.from, bit: p.to });
  return `/api/export/stok-rapor?${u.toString()}`;
}

/** Dönem seçimi: hazır hap bağlantıları + özel aralık (GET formu), tek satır. */
export function PeriodBar({ period }: { period: Period }) {
  return (
    <div className="rp-bar">
      <nav className="rp-pills" aria-label="Dönem">
        {KEYS.map((k) => (
          <Link
            key={k}
            prefetch={false}
            className="rp-pill"
            href={k === "bu-ay" ? "/stok/rapor" : `/stok/rapor?donem=${k}`}
            aria-current={period.key === k ? "true" : undefined}
          >
            {PERIOD_LABEL[k]}
          </Link>
        ))}
      </nav>
      <form method="get" className="rp-range" aria-label="Özel aralık">
        <input type="hidden" name="donem" value="ozel" />
        <label>
          Başlangıç
          <input className="input" type="date" name="bas" defaultValue={period.from} required />
        </label>
        <label>
          Bitiş
          <input className="input" type="date" name="bit" defaultValue={period.to} required />
        </label>
        <button type="submit" className="btn btn-ink btn-sm">
          Uygula
        </button>
      </form>
    </div>
  );
}

export function RaporView({ report }: { report: Report; period: Period }) {
  const lines = report.lines ?? [];
  const cats = report.by_category ?? [];
  const sources = report.by_source ?? [];
  const sale = Number(report.sale_total);
  const profit = Number(report.profit);
  const margin = sale > 0 ? Math.round((profit / sale) * 100) : null;
  const qty = lines.reduce((t, l) => t + l.qty, 0);
  const catTotal = cats.reduce((t, c) => t + Number(c.sale_total), 0);
  const srcTotal = sources.reduce((t, s) => t + Number(s.sale_total), 0);
  return (
    <>
      <div className="rp-kpis">
        <div className="rp-kpi" data-testid="rapor-alis">
          <small>Alış toplamı</small>
          <b>{formatTL(report.purchase_total)}</b>
          <em>Bu dönemdeki alışlar</em>
        </div>
        <div className="rp-kpi" data-testid="rapor-satis">
          <small>Satış toplamı</small>
          <b>{formatTL(report.sale_total)}</b>
          <em>Maliyet {formatTL(report.cost_total)}</em>
        </div>
        <div className="rp-kpi rp-kpi-hero" data-testid="rapor-kar">
          <small>Kâr</small>
          <b className={neg(report.profit) ? "rp-neg" : undefined}>{formatTLSigned(report.profit)}</b>
          <em>{margin === null ? "Satış yok" : `Marj %${margin}`}</em>
        </div>
        <div className="rp-kpi" data-testid="rapor-adet">
          <small>Satılan cihaz</small>
          <b>{qty}</b>
          <em>
            {formatDay(report.from)} - {formatDay(report.to)}
          </em>
        </div>
      </div>

      <div className="rp-ws">
        <div className="rp-left rp-fill">
          <section className="stk-pane" aria-label="Kategoriye göre">
            <h2>Kategoriye göre</h2>
            {cats.length === 0 ? (
              <p className="rp-hint">Bu dönemde satış yok.</p>
            ) : (
              <ul className="rp-rows">
                {cats.map((c) => (
                  <li key={c.category_id}>
                    <div className="rp-row-top">
                      <strong>{c.category}</strong>
                      <span>{c.qty} adet</span>
                    </div>
                    <span className="rp-meter" aria-hidden="true">
                      <i style={{ width: `${pct(c.sale_total, catTotal)}%` }} />
                    </span>
                    <div className="rp-amts">
                      <span>
                        Satış <b>{formatTL(c.sale_total)}</b>
                      </span>
                      <span>
                        Maliyet <b>{formatTL(c.cost_total)}</b>
                      </span>
                      <span className={neg(c.profit) ? "rp-neg" : undefined}>
                        Kâr <b>{formatTLSigned(c.profit)}</b>
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="stk-pane" aria-label="Kaynağa göre">
            <h2>Kaynağa göre</h2>
            {sources.length === 0 ? (
              <p className="rp-hint">Bu dönemde hareket yok.</p>
            ) : (
              <ul className="rp-rows">
                {sources.map((s) => (
                  <li key={s.source}>
                    <div className="rp-row-top">
                      <strong>{sourceLabel(s.source)}</strong>
                      <span>Alış {formatTL(s.purchase_total)}</span>
                    </div>
                    <span className="rp-meter" aria-hidden="true">
                      <i style={{ width: `${pct(s.sale_total, srcTotal)}%` }} />
                    </span>
                    <div className="rp-amts">
                      <span>
                        Satış <b>{formatTL(s.sale_total)}</b>
                      </span>
                      <span>
                        Maliyet <b>{formatTL(s.cost_total)}</b>
                      </span>
                      <span className={neg(s.profit) ? "rp-neg" : undefined}>
                        Kâr <b>{formatTLSigned(s.profit)}</b>
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <section className="stk-pane rp-fill" aria-label="Satış satırları">
          <h2>Satış satırları</h2>
          {lines.length === 0 ? (
            <div className="rp-empty-box">
              <strong>Bu dönemde satış yok</strong>
              <span>Başka bir dönem seçin.</span>
            </div>
          ) : (
            <div className="stk-scroll rp-table-wrap">
              <table className="stk-table rp-lines" data-testid="rapor-satirlar">
                <thead>
                  <tr>
                    <th scope="col">Tarih</th>
                    <th scope="col">Cihaz</th>
                    <th scope="col" className="num">
                      Alış
                    </th>
                    <th scope="col" className="num">
                      Satış
                    </th>
                    <th scope="col" className="num">
                      Kâr
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l, i) => (
                    <tr key={`${l.sale_id}-${l.unit_id ?? l.model}-${i}`}>
                      <td>{formatDay(l.sold_on)}</td>
                      <td className="rp-dev">
                        {l.unit_id ? (
                          <Link prefetch={false} href={`/stok/cihaz/${l.unit_id}`}>
                            {l.brand} {l.model}
                          </Link>
                        ) : (
                          <>
                            {l.brand} {l.model}
                          </>
                        )}
                        <small>
                          {l.serial ?? `${l.qty} adet`}
                          {l.buyer ? `, ${l.buyer}` : ""}
                        </small>
                      </td>
                      <td className="num">{formatTL(Number(l.unit_cost) * l.qty)}</td>
                      <td className="num">{formatTL(Number(l.unit_price) * l.qty)}</td>
                      <td className={`num${neg(l.profit) ? " rp-neg" : ""}`}>{formatTLSigned(l.profit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {lines.length >= 2000 ? <p className="rp-note">En fazla 2000 satır gösterilir; kalanı için dönemi daraltın.</p> : null}
        </section>
      </div>
    </>
  );
}
