import Link from "next/link";
import { EmptyState } from "@/components/ui";
import { formatDay, formatTL, formatTLSigned, sourceLabel } from "@/lib/stok/format";
import { PERIOD_LABEL, type Period, type PeriodKey } from "./period";
import type { Report } from "./types";
import "@/components/stok/liste/liste.css";
import "./rapor.css";

const KEYS: PeriodKey[] = ["bu-ay", "gecen-ay", "son-30"];

function neg(v: number | string): boolean {
  return Number(v) < 0;
}

function exportHref(p: Period): string {
  const u = new URLSearchParams({ bas: p.from, bit: p.to });
  return `/api/export/stok-rapor?${u.toString()}`;
}

/** Dönem seçimi: hazır hap bağlantıları + özel aralık (GET formu). */
export function PeriodBar({ period }: { period: Period }) {
  return (
    <div className="rp-period">
      <nav className="sk-pills" aria-label="Dönem">
        {KEYS.map((k) => (
          <Link
            key={k}
            prefetch={false}
            className="sk-pill"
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

export function RaporView({ report, period }: { report: Report; period: Period }) {
  const lines = report.lines ?? [];
  const cats = report.by_category ?? [];
  const sources = report.by_source ?? [];
  return (
    <>
      <div className="sk-toolbar">
        <p className="sk-muted" data-testid="rapor-donem">
          {formatDay(report.from)} - {formatDay(report.to)}
        </p>
        <a className="btn btn-ghost btn-sm" href={exportHref(period)} download>
          Excel (CSV) indir
        </a>
      </div>

      <div className="rp-stats">
        <div className="sk-stat" data-testid="rapor-alis">
          <b>{formatTL(report.purchase_total)}</b>
          <span>Alış toplamı</span>
          <em>Bu dönemdeki alışlar</em>
        </div>
        <div className="sk-stat" data-testid="rapor-satis">
          <b>{formatTL(report.sale_total)}</b>
          <span>Satış toplamı</span>
          <em>Maliyet {formatTL(report.cost_total)}</em>
        </div>
        <div className="sk-stat" data-testid="rapor-kar">
          <b className={neg(report.profit) ? "rp-neg" : undefined}>{formatTLSigned(report.profit)}</b>
          <span>Kâr</span>
          <em>Satış eksi alış maliyeti</em>
        </div>
      </div>

      <section className="rp-section" aria-label="Kategoriye göre">
        <h2>Kategoriye göre</h2>
        {cats.length === 0 ? (
          <p className="sk-empty-line">Bu dönemde satış yok.</p>
        ) : (
          <div className="rp-table-wrap">
            <table className="rp-table">
              <thead>
                <tr>
                  <th scope="col">Kategori</th>
                  <th scope="col" className="num">Adet</th>
                  <th scope="col" className="num">Satış</th>
                  <th scope="col" className="num">Maliyet</th>
                  <th scope="col" className="num">Kâr</th>
                </tr>
              </thead>
              <tbody>
                {cats.map((c) => (
                  <tr key={c.category_id}>
                    <td>{c.category}</td>
                    <td className="num">{c.qty}</td>
                    <td className="num">{formatTL(c.sale_total)}</td>
                    <td className="num">{formatTL(c.cost_total)}</td>
                    <td className={`num${neg(c.profit) ? " rp-neg" : ""}`}>{formatTLSigned(c.profit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rp-section" aria-label="Kaynağa göre">
        <h2>Kaynağa göre</h2>
        <div className="rp-table-wrap">
          <table className="rp-table">
            <thead>
              <tr>
                <th scope="col">Kaynak</th>
                <th scope="col" className="num">Alış</th>
                <th scope="col" className="num">Satış</th>
                <th scope="col" className="num">Maliyet</th>
                <th scope="col" className="num">Kâr</th>
              </tr>
            </thead>
            <tbody>
              {sources.map((s) => (
                <tr key={s.source}>
                  <td>{sourceLabel(s.source)}</td>
                  <td className="num">{formatTL(s.purchase_total)}</td>
                  <td className="num">{formatTL(s.sale_total)}</td>
                  <td className="num">{formatTL(s.cost_total)}</td>
                  <td className={`num${neg(s.profit) ? " rp-neg" : ""}`}>{formatTLSigned(s.profit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rp-section" aria-label="Satış satırları">
        <h2>Satış satırları</h2>
        {lines.length === 0 ? (
          <EmptyState title="Bu dönemde satış yok">Başka bir dönem seçin.</EmptyState>
        ) : (
          <>
            <div className="rp-table-wrap">
              <table className="rp-table" data-testid="rapor-satirlar">
                <thead>
                  <tr>
                    <th scope="col">Tarih</th>
                    <th scope="col">Cihaz</th>
                    <th scope="col" className="num">Alış</th>
                    <th scope="col" className="num">Satış</th>
                    <th scope="col" className="num">Kâr</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l, i) => (
                    <tr key={`${l.sale_id}-${l.unit_id ?? l.model}-${i}`}>
                      <td>{formatDay(l.sold_on)}</td>
                      <td>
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
            {lines.length >= 2000 ? <p className="rp-note">En fazla 2000 satır gösterilir; kalanı için dönemi daraltın.</p> : null}
          </>
        )}
      </section>
    </>
  );
}
