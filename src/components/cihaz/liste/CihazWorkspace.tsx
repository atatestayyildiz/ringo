"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import type { ReactNode } from "react";
import { BottomSheet } from "@/components/shell/BottomSheet";
import { Button, EmptyState, Input, Modal, Textarea, useToast } from "@/components/ui";
import { OperatorLogo } from "@/components/ui/OperatorLogo";
import {
  cancelRequestAction,
  markArrivedAction,
  reopenRequestAction,
  type DealerOption,
} from "@/app/(app)/cihazlar/actions";
import type { Database } from "@/lib/database.types";
import { FILTERS, cleanImei, formatDay, imeiError, waitingLabel, type FilterId } from "@/lib/cihaz/model";
import { formatPhone } from "@/lib/format";
import { RequestForm } from "./RequestForm";
import "./cihaz-liste.css";

export type DeviceRow = Database["public"]["Functions"]["device_list"]["Returns"][number];
export type PrefillCustomer = { id: string; full_name: string; phone: string };

type Props = {
  rows: DeviceRow[];
  total: number;
  page: number;
  pageSize: number;
  filter: FilterId;
  q: string;
  overdueCount: number;
  waitingCount: number;
  dealers: DealerOption[];
  today: string;
  isManager: boolean;
  prefill: PrefillCustomer | null;
  openNew: boolean;
  loadError?: string;
};

type Dlg =
  | { kind: "new" }
  | { kind: "edit"; row: DeviceRow }
  | { kind: "arrived"; row: DeviceRow }
  | { kind: "cancel"; row: DeviceRow }
  | { kind: "reopen"; row: DeviceRow };

const MQ = "(max-width: 760px)";
function useIsMobile() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(MQ);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(MQ).matches,
    () => false,
  );
}

/** Masaüstünde ortalanmış pencere, mobilde alt sayfa. */
function Pop({ open, onClose, title, mobile, children }: { open: boolean; onClose: () => void; title: string; mobile: boolean; children: ReactNode }) {
  return mobile ? (
    <BottomSheet open={open} onClose={onClose} title={title}>
      {children}
    </BottomSheet>
  ) : (
    <Modal open={open} onClose={onClose} title={title}>
      {children}
    </Modal>
  );
}

function buildHref(patch: { d?: FilterId; q?: string; s?: number }, cur: { d: FilterId; q: string }) {
  const u = new URLSearchParams();
  const d = patch.d ?? cur.d;
  const q = patch.q ?? cur.q;
  if (d !== "bekleyen") u.set("d", d);
  if (q) u.set("q", q);
  if (patch.s && patch.s > 1) u.set("s", String(patch.s));
  const s = u.toString();
  return s ? `/cihazlar?${s}` : "/cihazlar";
}

export function CihazWorkspace(p: Props) {
  const router = useRouter();
  const mobile = useIsMobile();
  const [extraDealers, setExtraDealers] = useState<DealerOption[]>([]);
  const dealers = useMemo(
    () => [...p.dealers, ...extraDealers.filter((d) => !p.dealers.some((x) => x.id === d.id))].sort((a, b) => a.name.localeCompare(b.name, "tr")),
    [p.dealers, extraDealers],
  );
  const [dlg, setDlg] = useState<Dlg | null>(p.openNew ? { kind: "new" } : null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [q, setQ] = useState(p.q);
  const [, startTransition] = useTransition();
  const toast = useToast();
  const lastQ = useRef(p.q);

  // Arama: yazdıkça adres güncellenir (sunucu süzer)
  useEffect(() => {
    const term = q.trim();
    if (term === lastQ.current) return;
    const t = setTimeout(() => {
      lastQ.current = term;
      startTransition(() => router.replace(buildHref({ q: term, s: 1 }, { d: p.filter, q: term })));
    }, 300);
    return () => clearTimeout(t);
  }, [q, p.filter, router]);

  const selected = useMemo(() => p.rows.find((r) => r.id === selectedId) ?? null, [p.rows, selectedId]);
  const cur = { d: p.filter, q: p.q };
  const pageCount = Math.max(1, Math.ceil(p.total / p.pageSize));

  const closeDlg = useCallback(() => {
    setDlg(null);
    // ?yeni= adresi kapanınca temizlenir; yenilemede form yeniden açılmasın.
    const u = new URL(window.location.href);
    if (u.searchParams.has("yeni")) {
      u.searchParams.delete("yeni");
      window.history.replaceState(null, "", `${u.pathname}${u.search}`);
    }
  }, []);
  const done = useCallback(() => {
    setDlg(null);
    setSelectedId(null);
    router.refresh();
  }, [router]);

  const countOf = (id: FilterId) => (id === "geciken" ? p.overdueCount : id === "bekleyen" ? p.waitingCount : null);

  const detailOpen = selected !== null;
  const detail = selected ? <Detail row={selected} isManager={p.isManager} onAct={setDlg} /> : null;

  return (
    <div className="cz-shell">
      <div className="cz-head">
        <div>
          <h1>Cihaz talepleri</h1>
          <p className="cz-sub">Bayiden istenen cihazlar, IMEI ve geliş takibi.</p>
        </div>
        <div className="cz-head-end">
          <Link prefetch={false} className="cz-link cz-bayi" href="/cihazlar/bayiler">
            Bayiler
          </Link>
          <Button variant="brand" onClick={() => setDlg({ kind: "new" })}>
            Yeni talep
          </Button>
        </div>
      </div>

      <div className="cz-bar">
        <input
          className="input cz-search"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Ad, telefon, IMEI veya model ara"
          aria-label="Ad, telefon, IMEI veya model ara"
          enterKeyHint="search"
        />
        <nav className="cz-pills" aria-label="Talep süzgeci">
          {FILTERS.map((f) => {
            const n = countOf(f.id);
            const active = f.id === p.filter;
            return (
              <Link
                key={f.id}
                prefetch={false}
                href={buildHref({ d: f.id, s: 1 }, cur)}
                className="cz-pill"
                data-tone={f.id === "geciken" && (n ?? 0) > 0 ? "warn" : undefined}
                aria-current={active ? "page" : undefined}
              >
                {f.label}
                {n !== null ? <em>{n}</em> : null}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="cz-ws" data-detail={detailOpen && !mobile ? "open" : undefined}>
        <section className="cz-list-pane" aria-label="Talep listesi">
          {p.loadError ? (
            <p className="cz-err" role="alert">
              {p.loadError}
            </p>
          ) : p.rows.length === 0 ? (
            <EmptyState
              title={p.q ? "Aramaya uyan talep yok" : "Bu süzgeçte talep yok"}
              action={
                <Button variant="brand" onClick={() => setDlg({ kind: "new" })}>
                  Yeni talep
                </Button>
              }
            >
              {p.q ? "Başka bir ad, telefon, IMEI ya da model deneyin." : "Yeni bir cihaz talebi açabilirsiniz."}
            </EmptyState>
          ) : (
            <ul className="cz-rows">
              {p.rows.map((r) => (
                <li key={r.id}>
                  <Row row={r} active={r.id === selectedId} onOpen={() => setSelectedId(r.id)} onArrived={() => setDlg({ kind: "arrived", row: r })} />
                </li>
              ))}
            </ul>
          )}
          {pageCount > 1 ? (
            <nav className="cz-pager" aria-label="Sayfalar">
              {p.page > 1 ? (
                <Link prefetch={false} href={buildHref({ s: p.page - 1 }, cur)}>
                  Önceki
                </Link>
              ) : (
                <span />
              )}
              <span>
                {p.page} / {pageCount}
              </span>
              {p.page < pageCount ? (
                <Link prefetch={false} href={buildHref({ s: p.page + 1 }, cur)}>
                  Sonraki
                </Link>
              ) : (
                <span />
              )}
            </nav>
          ) : null}
        </section>

        {!mobile ? (
          <aside className="cz-detail" aria-label="Talep ayrıntısı">
            {detail ?? <p className="cz-note">Ayrıntı için listeden bir talep seçin.</p>}
          </aside>
        ) : null}
      </div>

      {mobile ? (
        <BottomSheet open={detailOpen && dlg === null} onClose={() => setSelectedId(null)} title="Talep ayrıntısı">
          {detail}
        </BottomSheet>
      ) : null}

      <Pop open={dlg?.kind === "new" || dlg?.kind === "edit"} onClose={closeDlg} title={dlg?.kind === "edit" ? "Talebi düzenle" : "Yeni talep"} mobile={mobile}>
        {dlg?.kind === "new" || dlg?.kind === "edit" ? (
          <RequestForm
            row={dlg.kind === "edit" ? dlg.row : null}
            prefill={dlg.kind === "new" ? p.prefill : null}
            dealers={dealers}
            today={p.today}
            onClose={closeDlg}
            onSaved={() => {
              closeDlg();
              done();
            }}
            onDealerAdded={(d) => setExtraDealers((l) => [...l, d])}
          />
        ) : null}
      </Pop>

      <Pop open={dlg?.kind === "arrived"} onClose={closeDlg} title="Cihaz geldi" mobile={mobile}>
        {dlg?.kind === "arrived" ? (
          <ArrivedForm row={dlg.row} today={p.today} onClose={closeDlg} onDone={() => { toast("Cihaz geldi olarak kaydedildi."); done(); }} />
        ) : null}
      </Pop>

      <Pop open={dlg?.kind === "cancel"} onClose={closeDlg} title="Talebi iptal et" mobile={mobile}>
        {dlg?.kind === "cancel" ? (
          <ReasonForm
            label="İptal gerekçesi"
            submit="Talebi iptal et"
            intro={`${dlg.row.customer_name}, ${dlg.row.brand} ${dlg.row.model}`}
            run={(reason) => cancelRequestAction({ id: dlg.row.id, reason })}
            onClose={closeDlg}
            onDone={() => { toast("Talep iptal edildi."); done(); }}
          />
        ) : null}
      </Pop>

      <Pop open={dlg?.kind === "reopen"} onClose={closeDlg} title="Bekliyor'a geri al" mobile={mobile}>
        {dlg?.kind === "reopen" ? (
          <ReasonForm
            label="Geri alma gerekçesi"
            submit="Bekliyor'a geri al"
            intro={`${dlg.row.customer_name}, ${dlg.row.brand} ${dlg.row.model}`}
            run={(reason) => reopenRequestAction({ id: dlg.row.id, reason })}
            onClose={closeDlg}
            onDone={() => { toast("Talep bekliyor durumuna alındı."); done(); }}
          />
        ) : null}
      </Pop>
    </div>
  );
}

function statusChip(r: DeviceRow) {
  if (r.status === "arrived") return <span className="st" data-s="done">Geldi</span>;
  if (r.status === "cancelled") return <span className="st" data-s="bad">İptal</span>;
  return null;
}

function Row({ row: r, active, onOpen, onArrived }: { row: DeviceRow; active: boolean; onOpen: () => void; onArrived: () => void }) {
  return (
    <div className="cz-row-card" data-active={active ? "true" : undefined} data-overdue={r.is_overdue ? "true" : undefined}>
      <button type="button" className="cz-row-main" onClick={onOpen} aria-label={`${r.customer_name}, ${r.brand} ${r.model}`}>
        <span className="cz-r1">
          <b>{r.customer_name}</b>
          {statusChip(r)}
        </span>
        <span className="cz-r2">
          {r.brand} {r.model}
          <i aria-hidden="true">·</i>
          <span className="cz-imei" data-missing={r.imei ? undefined : "true"}>
            {r.imei ?? "IMEI bekleniyor"}
          </span>
        </span>
        <span className="cz-r3">
          <span>{r.dealer_name}</span>
          <i aria-hidden="true">·</i>
          <span>
            <OperatorLogo operator={r.operator} />
          </span>
          <i aria-hidden="true">·</i>
          <span>{formatDay(r.requested_on)}</span>
          {r.status === "waiting" ? (
            <span className="cz-days" data-overdue={r.is_overdue ? "true" : undefined}>
              {waitingLabel(r.days_waiting)}
            </span>
          ) : r.status === "arrived" ? (
            <span className="cz-days">Geldi {formatDay(r.arrived_on)}</span>
          ) : null}
        </span>
      </button>
      {r.status === "waiting" ? (
        <Button variant="ink" size="sm" className="cz-arrived-btn" onClick={onArrived} aria-label={`${r.customer_name} cihazı geldi`}>
          Geldi
        </Button>
      ) : null}
    </div>
  );
}

function Detail({ row: r, isManager, onAct }: { row: DeviceRow; isManager: boolean; onAct: (d: Dlg) => void }) {
  const dl = (k: string, v: ReactNode) => (
    <div className="cz-kv">
      <dt>{k}</dt>
      <dd>{v}</dd>
    </div>
  );
  return (
    <div className="cz-det">
      <div className="cz-det-top">
        <h2>
          {r.brand} {r.model}
        </h2>
        {statusChip(r)}
        {r.status === "waiting" ? (
          <span className="cz-days" data-overdue={r.is_overdue ? "true" : undefined}>
            {waitingLabel(r.days_waiting)}
          </span>
        ) : null}
      </div>
      <dl>
        {dl(
          "Müşteri",
          r.can_view_customer && r.customer_id ? (
            <Link prefetch={false} className="cz-link" href={`/musteriler?m=${encodeURIComponent(r.customer_id)}`}>
              {r.customer_name}
            </Link>
          ) : (
            r.customer_name
          ),
        )}
        {dl("Telefon", formatPhone(r.customer_phone) || r.customer_phone)}
        {dl("Operatör", <OperatorLogo operator={r.operator} />)}
        {dl("IMEI", r.imei ?? <span className="cz-imei" data-missing="true">IMEI bekleniyor</span>)}
        {dl("Bayi", <>{r.dealer_name}{r.dealer_is_active ? "" : " (pasif)"}{r.dealer_phone ? <>, <span className="cz-nw">{formatPhone(r.dealer_phone) || r.dealer_phone}</span></> : ""}</>)}
        {dl("Talep tarihi", formatDay(r.requested_on))}
        {r.note ? dl("Not", r.note) : null}
        {dl("Talebi açan", r.created_by_name ?? "-")}
        {r.status === "arrived" ? dl("Geliş", `${formatDay(r.arrived_on)}${r.arrived_by_name ? `, ${r.arrived_by_name}` : ""}`) : null}
        {r.status === "cancelled" ? dl("İptal", `${r.cancelled_by_name ?? ""}${r.cancel_reason ? `: ${r.cancel_reason}` : ""}`) : null}
        {r.reopen_reason ? dl("Geri alma", `${r.reopened_by_name ?? ""}: ${r.reopen_reason}`) : null}
      </dl>
      <div className="cz-actions">
        {r.status === "waiting" ? (
          <>
            <Button variant="brand" block onClick={() => onAct({ kind: "arrived", row: r })}>
              Geldi
            </Button>
            <Button variant="soft" block onClick={() => onAct({ kind: "edit", row: r })}>
              Düzenle
            </Button>
            <Button variant="soft" block onClick={() => onAct({ kind: "cancel", row: r })}>
              İptal et
            </Button>
          </>
        ) : null}
        {r.status === "arrived" && isManager ? (
          <Button variant="soft" block onClick={() => onAct({ kind: "reopen", row: r })}>
            Bekliyor&apos;a geri al
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function ArrivedForm({ row, today, onClose, onDone }: { row: DeviceRow; today: string; onClose: () => void; onDone: () => void }) {
  const needImei = !row.imei;
  const [imei, setImei] = useState("");
  const [day, setDay] = useState(today);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const ie = imeiError(imei, needImei);
    if (ie) return setError(ie);
    setBusy(true);
    const r = await markArrivedAction({ id: row.id, arrived_on: day, imei: needImei ? cleanImei(imei) : undefined });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onDone();
  }

  return (
    <form className="cz-form" onSubmit={submit} noValidate>
      <p className="cz-note">
        {row.customer_name}, {row.brand} {row.model}
      </p>
      {needImei ? (
        <Input label="Cihazın IMEI numarası" value={imei} onChange={(e) => setImei(e.target.value)} inputMode="numeric" maxLength={19} autoComplete="off" data-autofocus />
      ) : (
        <p className="cz-note">IMEI: {row.imei}</p>
      )}
      <Input label="Geliş tarihi" type="date" value={day} min={row.requested_on} max={today} onChange={(e) => setDay(e.target.value)} />
      {error ? (
        <p className="cz-err" role="alert">
          {error}
        </p>
      ) : null}
      <div className="cz-foot">
        <Button variant="soft" onClick={onClose} disabled={busy}>
          Vazgeç
        </Button>
        <Button type="submit" variant="brand" disabled={busy}>
          {busy ? "Kaydediliyor" : "Geldi olarak kaydet"}
        </Button>
      </div>
    </form>
  );
}

function ReasonForm({
  label,
  submit: submitLabel,
  intro,
  run,
  onClose,
  onDone,
}: {
  label: string;
  submit: string;
  intro: string;
  run: (reason: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  onClose: () => void;
  onDone: () => void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function go(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (reason.trim().length < 3) return setError("Gerekçe girin (en az 3 karakter).");
    setBusy(true);
    const r = await run(reason.trim());
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onDone();
  }

  return (
    <form className="cz-form" onSubmit={go} noValidate>
      <p className="cz-note">{intro}</p>
      <Textarea label={label} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={3} data-autofocus />
      {error ? (
        <p className="cz-err" role="alert">
          {error}
        </p>
      ) : null}
      <div className="cz-foot">
        <Button variant="soft" onClick={onClose} disabled={busy}>
          Vazgeç
        </Button>
        <Button type="submit" variant="ink" disabled={busy}>
          {busy ? "Kaydediliyor" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
