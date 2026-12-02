"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { cancelTxAction, txDetailAction } from "@/app/(app)/stok/islemler/actions";
import { customerHref } from "@/components/mesajlar/customer";
import { Button, ButtonLink, Card, EmptyState, Modal, Sheet, Textarea, useToast } from "@/components/ui";
import { formatDay, formatTL, formatTLSigned } from "@/lib/stok/format";
import {
  itemsLabel,
  kindLabel,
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

type Open = { kind: TxKind; id: string };

function listHref(p: { tur: string; donem: Period; sayfa?: number }) {
  const u = new URLSearchParams();
  if (p.tur) u.set("tur", p.tur);
  if (p.donem !== "tumu") u.set("donem", p.donem);
  if (p.sayfa && p.sayfa > 1) u.set("sayfa", String(p.sayfa));
  const s = u.toString();
  return s ? `/stok/islemler?${s}` : "/stok/islemler";
}

/** /stok/islemler: alış ve satışların birleşik listesi, süzgeçler, ayrıntı paneli ve iptal. */
export function IslemList({
  items,
  total,
  page,
  pageSize,
  tur,
  donem,
  openRef,
}: {
  items: TxItem[];
  total: number;
  page: number;
  pageSize: number;
  tur: "" | "alis" | "satis";
  donem: Period;
  openRef: Open | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState<Open | null>(openRef);
  const [detail, setDetail] = useState<PurchaseDetail | SaleDetail | null>(null);
  const [detailError, setDetailError] = useState<string | undefined>();
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");
  const [cancelError, setCancelError] = useState<string | undefined>();
  const [pending, start] = useTransition();
  const seq = useRef(0);

  const pageCount = Math.max(1, Math.ceil(total / pageSize));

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

  return (
    <>
      <div className="page-head sk-head">
        <div>
          <h1>İşlemler</h1>
          <p>
            Alış ve satışlar, yeniden eskiye.{" "}
            <Link prefetch={false} href="/stok">
              Stoka dön
            </Link>
          </p>
        </div>
        <div className="sk-actions">
          <ButtonLink href="/stok/alis" variant="brand">
            Alış yap
          </ButtonLink>
          <ButtonLink href="/stok/satis" variant="ink">
            Satış yap
          </ButtonLink>
        </div>
      </div>

      <div className="sk-pills" role="navigation" aria-label="Tür süzgeci">
        {(
          [
            ["", "Tümü"],
            ["alis", "Alışlar"],
            ["satis", "Satışlar"],
          ] as const
        ).map(([v, label]) => (
          <Link
            key={v || "hepsi"}
            prefetch={false}
            className="sk-pill"
            href={listHref({ tur: v, donem })}
            aria-current={tur === v ? "true" : undefined}
          >
            {label}
          </Link>
        ))}
      </div>
      <div className="sk-pills" role="navigation" aria-label="Dönem süzgeci">
        {PERIODS.map((d) => (
          <Link
            key={d.value}
            prefetch={false}
            className="sk-pill"
            href={listHref({ tur, donem: d.value })}
            aria-current={donem === d.value ? "true" : undefined}
          >
            {d.label}
          </Link>
        ))}
      </div>

      <Card>
        {items.length === 0 ? (
          <EmptyState title="İşlem yok">
            {tur || donem !== "tumu" ? "Bu süzgeçle eşleşen işlem yok." : "Alış ya da satış yaptığınızda burada görünür."}
          </EmptyState>
        ) : (
          <>
            <div className="ik-colhead" aria-hidden="true">
              <span>Tarih</span>
              <span>Tür</span>
              <span>Karşı taraf</span>
              <span>Kalem</span>
              <span>Tutar</span>
              <span>Ödeme</span>
            </div>
            <ul className="sk-list" aria-label="İşlemler">
              {items.map((it) => {
                const cancelled = it.status === "cancelled";
                return (
                  <li key={`${it.kind}-${it.id}`}>
                    <button
                      type="button"
                      className={`ik-row${cancelled ? " ik-cancelled" : ""}`}
                      onClick={() => openRow({ kind: it.kind, id: it.id })}
                      aria-label={`${kindLabel(it.kind)}, ${it.counterparty ?? "belirtilmemiş"}, ${formatDay(it.date)}`}
                    >
                      <span className="sk-cell">
                        <small>Tarih</small>
                        {formatDay(it.date)}
                      </span>
                      <span className="sk-cell ik-type">
                        <span className={`ik-pill ik-${it.kind}`}>{kindLabel(it.kind)}</span>
                        {cancelled ? <span className="ik-badge">İptal edildi</span> : null}
                      </span>
                      <span className="sk-main ik-who">
                        <small className="ik-sub">{subtypeLabel(it.kind, it.subtype)}</small>
                        <b>{it.counterparty || "Belirtilmemiş"}</b>
                      </span>
                      <span className="sk-cell">
                        <small>Kalem</small>
                        {itemsLabel(it.line_count, it.items_summary)}
                      </span>
                      <span className="sk-cell ik-amount">
                        <small>Tutar</small>
                        {formatTL(it.total)}
                      </span>
                      <span className="sk-cell">
                        <small>Ödeme</small>
                        {paymentLabel(it.payment_method)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {pageCount > 1 ? (
              <nav className="sk-pager" aria-label="Sayfalar">
                <span>
                  {total} kayıt, sayfa {page} / {pageCount}
                </span>
                <span className="sk-pager-links">
                  {page > 1 ? (
                    <Link prefetch={false} className="btn btn-soft btn-sm" href={listHref({ tur, donem, sayfa: page - 1 })}>
                      Önceki
                    </Link>
                  ) : null}
                  {page < pageCount ? (
                    <Link prefetch={false} className="btn btn-soft btn-sm" href={listHref({ tur, donem, sayfa: page + 1 })}>
                      Sonraki
                    </Link>
                  ) : null}
                </span>
              </nav>
            ) : null}
          </>
        )}
      </Card>

      <Sheet
        open={open !== null}
        onClose={closeDetail}
        title={open ? (open.kind === "purchase" ? "Alış ayrıntısı" : "Satış ayrıntısı") : "Ayrıntı"}
      >
        {detailError ? (
          <div className="form-error" role="alert">
            {detailError}
          </div>
        ) : !detail || !open ? (
          <p className="sk-muted">Yükleniyor...</p>
        ) : (
          <DetailBody kind={open.kind} detail={detail} onCancel={askCancel} />
        )}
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
          <p className="sk-muted">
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
        <span className="sk-muted">{formatDay(day)}</span>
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
                      <Link prefetch={false} href={`/stok/cihaz/${l.unit_id}`} className="sk-mono">
                        {l.serial}
                      </Link>
                    ) : (
                      `${l.qty} adet`
                    )}
                    {l.serial2 ? <span className="sk-mono"> / {l.serial2}</span> : null}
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
                      <Link prefetch={false} href={`/stok/cihaz/${l.unit_id}`} className="sk-mono">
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
          <p className="sk-muted">{d.note}</p>
        </>
      ) : null}

      <p className="sk-muted ik-meta">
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
