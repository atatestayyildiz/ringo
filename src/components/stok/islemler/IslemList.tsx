"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { cancelTxAction, txDetailAction } from "@/app/(app)/stok/islemler/actions";
import { customerHref } from "@/components/mesajlar/customer";
import { StokHead } from "@/components/stok/StokHead";
import { Button, ButtonLink, Modal, Sheet, Textarea, useToast } from "@/components/ui";
import { formatDay, formatTL, formatTLSigned } from "@/lib/stok/format";
import {
  itemsLabel,
  kindLabel,
  matchesQuery,
  paymentLabel,
  PERIODS,
  subtypeLabel,
  type Period,
  type PurchaseDetail,
  type SaleDetail,
  type TxItem,
  type TxKind,
} from "./shared";

const FAILED = "İşlem tamamlanamadı. Bağlantınızı kontrol edip tekrar deneyin.";
const DESKTOP = "(min-width: 1181px)";

type Open = { kind: TxKind; id: string };
export type Summary = { purchase: number; sale: number; profit: number };
type Custom = { from: string; to: string } | null;

function listHref(p: { tur: string; donem: Period; sayfa?: number; custom?: Custom }) {
  const u = new URLSearchParams();
  if (p.tur) u.set("tur", p.tur);
  if (p.donem !== "tumu") u.set("donem", p.donem);
  if (p.donem === "ozel" && p.custom) {
    u.set("bas", p.custom.from);
    u.set("bit", p.custom.to);
  }
  if (p.sayfa && p.sayfa > 1) u.set("sayfa", String(p.sayfa));
  const s = u.toString();
  return s ? `/stok/islemler?${s}` : "/stok/islemler";
}

function useDesktop(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(DESKTOP);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(DESKTOP).matches,
    () => false,
  );
}

const TUR: readonly (readonly ["" | "alis" | "satis", string])[] = [
  ["", "Tümü"],
  ["alis", "Alış"],
  ["satis", "Satış"],
];

/** /stok/islemler: alış ve satışların birleşik listesi (masaüstünde tablo + sağ ayrıntı bölmesi), süzgeçler, iptal. */
export function IslemList({
  items,
  total,
  page,
  pageSize,
  tur,
  donem,
  openRef,
  custom,
  summary,
}: {
  items: TxItem[];
  total: number;
  page: number;
  pageSize: number;
  tur: "" | "alis" | "satis";
  donem: Period;
  openRef: Open | null;
  custom: Custom;
  summary: Summary | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const desktop = useDesktop();
  const [open, setOpen] = useState<Open | null>(openRef);
  const [detail, setDetail] = useState<PurchaseDetail | SaleDetail | null>(null);
  const [detailError, setDetailError] = useState<string | undefined>();
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");
  const [cancelError, setCancelError] = useState<string | undefined>();
  const [pending, start] = useTransition();
  const [q, setQ] = useState("");
  const [bas, setBas] = useState(custom?.from ?? "");
  const [bit, setBit] = useState(custom?.to ?? "");
  const seq = useRef(0);

  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const shown = items.filter((it) => matchesQuery(it, q));
  const rangeOk = bas !== "" && bit !== "" && bas <= bit;

  function fetchDetail(o: Open) {
    const n = ++seq.current;
    txDetailAction(o.kind, o.id)
      .catch(() => ({ ok: false as const, error: FAILED }))
      .then((res) => {
        if (n !== seq.current) return;
        if (res.ok) setDetail(res.detail);
        else setDetailError(res.error);
      });
  }

  function load(o: Open) {
    setDetail(null);
    setDetailError(undefined);
    fetchDetail(o);
  }

  useEffect(() => {
    // yalnız ilk açılışta (?ac= ile gelindiyse); durum zaten boş
    if (openRef) fetchDetail(openRef);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openRow = (o: Open) => {
    setOpen(o);
    load(o);
  };
  const closeDetail = () => {
    seq.current++;
    setOpen(null);
    setDetail(null);
    setDetailError(undefined);
    setConfirming(false);
  };
  const askCancel = () => {
    setReason("");
    setCancelError(undefined);
    setConfirming(true);
  };

  const submitCancel = () => {
    if (!open) return;
    if (!reason.trim()) {
      setCancelError("İptal gerekçesini yazın.");
      return;
    }
    const o = open;
    start(async () => {
      let res;
      try {
        res = await cancelTxAction(o.kind, o.id, reason);
      } catch {
        res = { ok: false as const, error: FAILED };
      }
      if (!res.ok) {
        setCancelError(res.error);
        return;
      }
      toast(o.kind === "purchase" ? "Alış iptal edildi." : "Satış iptal edildi.");
      setConfirming(false);
      setReason("");
      load(o);
      router.refresh();
    });
  };

  const detailTitle = open ? (open.kind === "purchase" ? "Alış ayrıntısı" : "Satış ayrıntısı") : "Ayrıntı";
  const detailBody = detailError ? (
    <div className="form-error" role="alert">
      {detailError}
    </div>
  ) : !detail || !open ? (
    <p className="text-ink-2">Yükleniyor...</p>
  ) : (
    <DetailBody kind={open.kind} detail={detail} onCancel={askCancel} />
  );
  const periodLabel =
    donem === "ozel" && custom ? `${formatDay(custom.from)} - ${formatDay(custom.to)}` : (PERIODS.find((p) => p.value === donem)?.label ?? "Tümü");

  return (
    <>
      <StokHead
        title="İşlemler"
        sub="Alış ve satışlar, yeniden eskiye."
        actions={
          <>
            <ButtonLink href="/stok/alis" variant="brand">
              Alış yap
            </ButtonLink>
            <ButtonLink href="/stok/satis" variant="ink">
              Satış yap
            </ButtonLink>
          </>
        }
      />

      <div className="stk-ws-2">
        <section className="stk-pane stk-fill" aria-label="İşlem listesi">
          <div className="ik-filters">
            <div className="ik-pills" role="navigation" aria-label="Tür süzgeci">
              {TUR.map(([v, label]) => (
                <Link
                  key={v || "hepsi"}
                  prefetch={false}
                  className="sk-pill ik-fpill"
                  href={listHref({ tur: v, donem, custom })}
                  aria-current={tur === v ? "true" : undefined}
                >
                  {label}
                </Link>
              ))}
            </div>
            <div className="ik-pills" role="navigation" aria-label="Dönem süzgeci">
              {PERIODS.filter((d) => d.value !== "ozel").map((d) => (
                <Link
                  key={d.value}
                  prefetch={false}
                  className="sk-pill ik-fpill"
                  href={listHref({ tur, donem: d.value })}
                  aria-current={donem === d.value ? "true" : undefined}
                >
                  {d.label}
                </Link>
              ))}
            </div>
            <form
              className="ik-range"
              aria-label="Özel aralık"
              onSubmit={(e) => {
                e.preventDefault();
                if (rangeOk) router.push(listHref({ tur, donem: "ozel", custom: { from: bas, to: bit } }));
              }}
            >
              <input
                className="input ik-date"
                type="date"
                aria-label="Başlangıç günü"
                value={bas}
                max={bit || undefined}
                onChange={(e) => setBas(e.target.value)}
              />
              <input
                className="input ik-date"
                type="date"
                aria-label="Bitiş günü"
                value={bit}
                min={bas || undefined}
                onChange={(e) => setBit(e.target.value)}
              />
              <button type="submit" className="sk-pill ik-fpill" disabled={!rangeOk} aria-current={donem === "ozel" ? "true" : undefined}>
                Aralığı uygula
              </button>
            </form>
            <input
              className="input ik-q"
              type="search"
              placeholder="Bu sayfada ara"
              aria-label="Listede ara"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>

          {items.length === 0 ? (
            <div className="stk-empty">
              <b>İşlem yok</b>
              <p>{tur || donem !== "tumu" ? "Bu süzgeçle eşleşen işlem yok." : "Alış ya da satış yaptığınızda burada görünür."}</p>
            </div>
          ) : (
            <div className="stk-scroll">
              <table className="stk-table ik-table" aria-label="İşlemler">
                <thead>
                  <tr>
                    <th>Tarih</th>
                    <th>Tür</th>
                    <th>Karşı taraf</th>
                    <th>Kalemler</th>
                    <th>Ödeme</th>
                    <th className="num">Tutar</th>
                    <th>Durum</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((it) => {
                    const cancelled = it.status === "cancelled";
                    const selected = open?.id === it.id && open.kind === it.kind;
                    const o = { kind: it.kind, id: it.id };
                    return (
                      <tr
                        key={`${it.kind}-${it.id}`}
                        data-clickable="true"
                        data-selected={selected ? "true" : undefined}
                        className={cancelled ? "ik-cancelled" : undefined}
                        onClick={() => openRow(o)}
                      >
                        <td data-label="Tarih" className="ik-nowrap">
                          {formatDay(it.date)}
                        </td>
                        <td data-label="Tür">
                          <span className={`ik-pill ik-${it.kind}`}>{kindLabel(it.kind)}</span>
                        </td>
                        <td data-label="Karşı taraf" className="ik-who">
                          <button
                            type="button"
                            className="ik-open"
                            aria-label={`${kindLabel(it.kind)}, ${it.counterparty ?? "belirtilmemiş"}, ${formatDay(it.date)}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              openRow(o);
                            }}
                          >
                            <b>{it.counterparty || "Belirtilmemiş"}</b>
                            <small>{subtypeLabel(it.kind, it.subtype)}</small>
                          </button>
                        </td>
                        <td data-label="Kalemler" className="ik-items">
                          {itemsLabel(it.line_count, it.items_summary)}
                        </td>
                        <td data-label="Ödeme" className="ik-nowrap">
                          {paymentLabel(it.payment_method)}
                        </td>
                        <td data-label="Tutar" className="num ik-amount">
                          {formatTL(it.total)}
                        </td>
                        <td data-label="Durum">{cancelled ? <span className="ik-badge" title="İptal edildi">İptal</span> : null}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {shown.length === 0 ? <p className="stk-empty">Bu sayfada eşleşen işlem yok.</p> : null}
            </div>
          )}

          {pageCount > 1 ? (
            <nav className="ik-pager" aria-label="Sayfalar">
              <span>
                {total} kayıt, sayfa {page} / {pageCount}
              </span>
              <span className="inline-flex gap-2">
                {page > 1 ? (
                  <Link prefetch={false} className="btn btn-soft btn-sm" href={listHref({ tur, donem, custom, sayfa: page - 1 })}>
                    Önceki
                  </Link>
                ) : null}
                {page < pageCount ? (
                  <Link prefetch={false} className="btn btn-soft btn-sm" href={listHref({ tur, donem, custom, sayfa: page + 1 })}>
                    Sonraki
                  </Link>
                ) : null}
              </span>
            </nav>
          ) : null}
        </section>

        <aside className="stk-pane stk-pane-sticky stk-fill ik-pane" aria-label="İşlem ayrıntısı">
          {desktop && open ? (
            <>
              <div className="ik-pane-head">
                <h2>{detailTitle}</h2>
                <button type="button" className="btn btn-soft btn-sm" onClick={closeDetail}>
                  Kapat
                </button>
              </div>
              <div className="stk-scroll">{detailBody}</div>
            </>
          ) : (
            <>
              <h2>Dönem özeti</h2>
              <p className="text-ink-2 ik-period">{periodLabel}</p>
              <dl className="ik-facts ik-sum">
                <div>
                  <dt>İşlem sayısı</dt>
                  <dd>{total}</dd>
                </div>
                <div>
                  <dt>Toplam alış</dt>
                  <dd>{summary ? formatTL(summary.purchase) : "-"}</dd>
                </div>
                <div>
                  <dt>Toplam satış</dt>
                  <dd>{summary ? formatTL(summary.sale) : "-"}</dd>
                </div>
                <div>
                  <dt>Kâr</dt>
                  <dd>{summary ? formatTLSigned(summary.profit) : "-"}</dd>
                </div>
              </dl>
              <p className="stk-empty">Bir işlem seçin; ayrıntısı burada açılır.</p>
            </>
          )}
        </aside>
      </div>

      <Sheet open={open !== null && !desktop} onClose={closeDetail} title={detailTitle}>
        {detailBody}
      </Sheet>

      <Modal
        open={confirming}
        onClose={() => (pending ? undefined : setConfirming(false))}
        title={open?.kind === "purchase" ? "Alış iptal edilsin mi?" : "Satış iptal edilsin mi?"}
      >
        <form
          className="sk-form"
          onSubmit={(e) => {
            e.preventDefault();
            submitCancel();
          }}
        >
          <p className="text-ink-2">
            {open?.kind === "purchase"
              ? "Alıştaki cihazlar stoktan çıkar. Cihaz satılmışsa ya da sonradan başka işlem yapılmışsa iptal edilemez."
              : "Satılan cihazlar tekrar stoğa döner. Bu işlem geri alınamaz; gerekirse yeniden satış girersiniz."}
          </p>
          <Textarea
            label="İptal gerekçesi"
            rows={3}
            maxLength={300}
            value={reason}
            data-autofocus=""
            onChange={(e) => setReason(e.target.value)}
          />
          {cancelError ? (
            <div className="form-error" role="alert">
              {cancelError}
            </div>
          ) : null}
          <div className="modal-foot">
            <Button variant="soft" onClick={() => setConfirming(false)} disabled={pending}>
              Vazgeç
            </Button>
            <Button type="submit" variant="brand" disabled={pending}>
              İptal et
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}

function who(kind: TxKind, d: PurchaseDetail | SaleDetail) {
  let name = "";
  let phone: string | null = null;
  let href: string | null = null;
  const partyHref = (n?: string) => (n ? `/stok/cariler?q=${encodeURIComponent(n)}` : null);
  if (kind === "purchase") {
    const p = d as PurchaseDetail;
    if (p.source === "supplier") {
      name = p.party?.name ?? "Tedarikçi";
      phone = p.party?.phone ?? null;
      href = partyHref(p.party?.name);
    } else {
      name = p.customer_name ?? "Müşteri";
      phone = p.customer_phone;
      href = p.customer_id ? customerHref(p.customer_id) : null;
    }
  } else {
    const s = d as SaleDetail;
    if (s.buyer_kind === "party") {
      name = s.party?.name ?? "Cari";
      phone = s.party?.phone ?? null;
      href = partyHref(s.party?.name);
    } else if (s.buyer_kind === "customer") {
      name = s.customer_name ?? "Müşteri";
      phone = s.customer_phone;
      href = s.customer_id ? customerHref(s.customer_id) : null;
    } else {
      name = s.retail_name ?? "Perakende alıcı";
      phone = s.retail_phone;
    }
  }
  return { name, phone, href };
}

function DetailBody({ kind, detail, onCancel }: { kind: TxKind; detail: PurchaseDetail | SaleDetail; onCancel: () => void }) {
  const d = detail;
  const p = kind === "purchase" ? (detail as PurchaseDetail) : null;
  const s = kind === "sale" ? (detail as SaleDetail) : null;
  const cancelled = d.status === "cancelled";
  const day = p ? p.purchased_on : s!.sold_on;
  const w = who(kind, d);

  return (
    <div className="ik-detail">
      <div className="ik-detail-head">
        <span className={`ik-pill ik-${kind}`}>{kindLabel(kind)}</span>
        {cancelled ? <span className="ik-badge">İptal edildi</span> : null}
        <span className="text-ink-2">{formatDay(day)}</span>
      </div>

      <dl className="ik-facts">
        <div>
          <dt>{p ? (p.source === "line" ? "Müşteri hattından" : "Tedarikçi") : "Alıcı"}</dt>
          <dd>
            {w.href ? (
              <Link prefetch={false} href={w.href}>
                {w.name}
              </Link>
            ) : (
              w.name
            )}
            {w.phone ? <small>{w.phone}</small> : null}
          </dd>
        </div>
        <div>
          <dt>Ödeme</dt>
          <dd>{paymentLabel(d.payment_method)}</dd>
        </div>
        <div>
          <dt>Tutar</dt>
          <dd className={cancelled ? "ik-strike" : undefined}>{formatTL(d.total)}</dd>
        </div>
        {s ? (
          <>
            <div>
              <dt>Maliyet</dt>
              <dd>{formatTL(s.cost_total)}</dd>
            </div>
            <div>
              <dt>Kâr</dt>
              <dd className={cancelled ? "ik-strike" : undefined}>{formatTLSigned(s.profit)}</dd>
            </div>
          </>
        ) : null}
        {p && p.source === "line" && (p.operator || p.installment_total) ? (
          <div>
            <dt>Hat bilgisi</dt>
            <dd>
              {[
                p.operator,
                p.installment_total ? formatTL(p.installment_total) : null,
                p.installment_months ? `${p.installment_months} ay` : null,
              ]
                .filter(Boolean)
                .join(", ")}
              <small>Yalnız bilgi, kâra girmez</small>
            </dd>
          </div>
        ) : null}
      </dl>

      <h3 className="ik-h">Kalemler</h3>
      <ul className="ik-lines" aria-label="Kalemler">
        {p
          ? p.lines.map((l) => (
              <li key={l.line_id}>
                <div>
                  <b>
                    {l.brand} {l.model}
                  </b>
                  <small>
                    {l.unit_id ? (
                      <Link prefetch={false} href={`/stok/cihaz/${l.unit_id}`} className="font-mono">
                        {l.serial}
                      </Link>
                    ) : (
                      `${l.qty} adet`
                    )}
                    {l.serial2 ? <span className="font-mono"> / {l.serial2}</span> : null}
                  </small>
                </div>
                <span className="ik-amount">{l.unit_id ? formatTL(l.unit_cost) : `${l.qty} x ${formatTL(l.unit_cost)}`}</span>
              </li>
            ))
          : s!.lines.map((l) => (
              <li key={l.line_id}>
                <div>
                  <b>
                    {l.brand} {l.model}
                  </b>
                  <small>
                    {l.unit_id ? (
                      <Link prefetch={false} href={`/stok/cihaz/${l.unit_id}`} className="font-mono">
                        {l.serial}
                      </Link>
                    ) : (
                      `${l.qty} adet`
                    )}{" "}
                    Maliyet {formatTL(l.unit_cost)}
                  </small>
                </div>
                <span className="ik-amount">
                  {l.unit_id ? formatTL(l.unit_price) : `${l.qty} x ${formatTL(l.unit_price)}`}
                  <small>Kâr {formatTLSigned(l.profit)}</small>
                </span>
              </li>
            ))}
      </ul>

      {d.note ? (
        <>
          <h3 className="ik-h">Not</h3>
          <p className="text-ink-2">{d.note}</p>
        </>
      ) : null}

      <p className="text-ink-2 ik-meta">
        Kaydeden: {d.created_by_name ?? "bilinmiyor"}
        {d.created_at ? `, ${formatDay(d.created_at.slice(0, 10))}` : ""}
      </p>

      {cancelled ? (
        <div className="ik-cancel-box">
          <b>İptal edildi</b>
          <p>Gerekçe: {d.cancel_reason ?? "-"}</p>
          <small>
            {d.cancelled_by_name ?? "bilinmiyor"}
            {d.cancelled_at ? `, ${formatDay(d.cancelled_at.slice(0, 10))}` : ""}
          </small>
        </div>
      ) : (
        <div className="ik-actions">
          <Button variant="soft" onClick={onCancel}>
            İptal et
          </Button>
        </div>
      )}
    </div>
  );
}
