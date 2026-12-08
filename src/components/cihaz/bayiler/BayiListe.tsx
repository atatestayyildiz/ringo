"use client";

import Link from "next/link";
import { useCallback, useMemo, useState, useSyncExternalStore, useTransition } from "react";
import { dealerRequestsAction, saveDealerAction } from "@/app/(app)/cihazlar/bayiler/actions";
import { BottomSheet } from "@/components/shell/BottomSheet";
import { Button, Chip, EmptyState, Input, Switch, Textarea, useToast } from "@/components/ui";
import { formatDate, formatPhone } from "@/lib/format";
import type { DealerRequest, DealerRow } from "./shared";
import "./bayiler.css";

const FAILED = "İşlem tamamlanamadı. Bağlantınızı kontrol edip tekrar deneyin.";
const MOBILE = "(max-width: 760px)";

type Form = { id: string | null; name: string; phone: string; note: string; is_active: boolean };
type Tab = "waiting" | "arrived" | "cancelled";
const TAB_LABEL: Record<Tab, string> = { waiting: "Bekleyen", arrived: "Gelen", cancelled: "İptal" };

function useIsMobile(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(MOBILE);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(MOBILE).matches,
    () => false,
  );
}

export function BayiListe({ dealers }: { dealers: DealerRow[] }) {
  const toast = useToast();
  const mobile = useIsMobile();
  const [pending, start] = useTransition();
  const [form, setForm] = useState<Form | null>(null);
  const [formError, setFormError] = useState<string | undefined>();
  const [selId, setSelId] = useState<string | null>(null);
  const [reqs, setReqs] = useState<{ rows: DealerRequest[]; total: number } | null>(null);
  const [reqError, setReqError] = useState<string | undefined>();
  const [tab, setTab] = useState<Tab>("waiting");
  const [text, setText] = useState("");

  const detail = useMemo(() => dealers.find((d) => d.id === selId) ?? null, [dealers, selId]);

  const visible = useMemo(() => {
    const t = text.trim().toLocaleLowerCase("tr");
    const digits = t.replace(/\D/g, "");
    if (!t) return dealers;
    return dealers.filter(
      (d) =>
        d.name.toLocaleLowerCase("tr").includes(t) ||
        (digits.length >= 3 && (d.phone ?? "").replace(/\D/g, "").includes(digits)),
    );
  }, [dealers, text]);

  const loadRequests = (id: string) => {
    setReqs(null);
    setReqError(undefined);
    start(async () => {
      let res;
      try {
        res = await dealerRequestsAction(id);
      } catch {
        res = { ok: false as const, error: FAILED };
      }
      if (res.ok) setReqs({ rows: res.rows, total: res.total });
      else setReqError(res.error);
    });
  };

  const openDetail = (d: DealerRow) => {
    setForm(null);
    setSelId(d.id);
    setTab("waiting");
    loadRequests(d.id);
  };

  const openForm = (d: DealerRow | null) => {
    setFormError(undefined);
    setForm(
      d
        ? { id: d.id, name: d.name, phone: d.phone ? formatPhone(d.phone) : "", note: d.note ?? "", is_active: d.is_active }
        : { id: null, name: "", phone: "", note: "", is_active: true },
    );
    if (!d) setSelId(null);
  };

  const closeAll = useCallback(() => {
    setForm(null);
    setSelId(null);
  }, []);

  const persist = (f: Form, okMsg: string, onFail?: (m: string) => void) => {
    start(async () => {
      let res;
      try {
        res = await saveDealerAction({ id: f.id ?? undefined, name: f.name, phone: f.phone, note: f.note, is_active: f.is_active });
      } catch {
        res = { ok: false as const, error: FAILED };
      }
      if (!res.ok) {
        onFail?.(res.error);
        return;
      }
      toast(okMsg);
      setForm(null);
    });
  };

  const save = () => {
    if (!form) return;
    if (!form.name.trim()) {
      setFormError("Bayi adı boş olamaz.");
      return;
    }
    persist(form, form.id ? "Bayi güncellendi." : "Bayi eklendi.", setFormError);
  };

  const toggleActive = (d: DealerRow) =>
    persist(
      { id: d.id, name: d.name, phone: d.phone ?? "", note: d.note ?? "", is_active: !d.is_active },
      d.is_active ? "Bayi pasife alındı." : "Bayi aktifleştirildi.",
      (m) => toast(m),
    );

  const counts = useMemo(() => {
    const c: Record<Tab, number> = { waiting: 0, arrived: 0, cancelled: 0 };
    for (const r of reqs?.rows ?? []) c[r.status] += 1;
    return c;
  }, [reqs]);

  const formEl = form ? (
    <form
      className="by-form"
      aria-label={form.id ? "Bayiyi düzenle" : "Bayi ekle"}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {!mobile ? <h2 style={{ fontSize: 16, margin: 0 }}>{form.id ? "Bayiyi düzenle" : "Bayi ekle"}</h2> : null}
      <Input label="Ad" value={form.name} maxLength={80} data-autofocus="" onChange={(e) => setForm({ ...form, name: e.target.value })} />
      <Input label="Telefon" type="tel" inputMode="tel" value={form.phone} maxLength={20} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
      <Textarea label="Not" rows={3} value={form.note} maxLength={500} onChange={(e) => setForm({ ...form, note: e.target.value })} />
      <Switch label="Aktif" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
      {formError ? (
        <div className="form-error" role="alert">
          {formError}
        </div>
      ) : null}
      <div className="by-form-foot">
        <Button variant="soft" onClick={() => (mobile ? closeAll() : setForm(null))} disabled={pending}>
          Vazgeç
        </Button>
        <Button type="submit" variant="brand" disabled={pending}>
          Kaydet
        </Button>
      </div>
    </form>
  ) : null;

  const shownReqs = (reqs?.rows ?? []).filter((r) => r.status === tab);
  const detailEl = detail ? (
    <>
      <div className="by-pane-head">
        {!mobile ? <h2>{detail.name}</h2> : <span />}
        <div className="by-actions">
          <Button size="sm" variant="soft" onClick={() => openForm(detail)}>
            Düzenle
          </Button>
          <Button size="sm" variant="soft" disabled={pending} onClick={() => toggleActive(detail)}>
            {detail.is_active ? "Pasife al" : "Aktifleştir"}
          </Button>
        </div>
      </div>
      <dl className="by-info">
        <dt>Telefon</dt>
        <dd>{detail.phone ? formatPhone(detail.phone) : "Yok"}</dd>
        <dt>Durum</dt>
        <dd>{detail.is_active ? "Aktif" : "Pasif"}</dd>
        <dt>Not</dt>
        <dd>{detail.note || "Yok"}</dd>
      </dl>
      <h3 style={{ fontSize: 14, fontWeight: 700, margin: 0 }}>Talepler</h3>
      <div className="by-tabs" role="group" aria-label="Talep durumu">
        {(Object.keys(TAB_LABEL) as Tab[]).map((k) => (
          <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>
            {TAB_LABEL[k]} ({reqs ? counts[k] : 0})
          </button>
        ))}
      </div>
      {reqError ? (
        <div className="form-error" role="alert">
          {reqError}
        </div>
      ) : null}
      {!reqs && !reqError ? <p className="by-count">Yükleniyor...</p> : null}
      {reqs ? (
        shownReqs.length === 0 ? (
          <p className="by-count">Bu durumda talep yok.</p>
        ) : (
          <ul className="by-req" aria-label={`${TAB_LABEL[tab]} talepler`}>
            {shownReqs.map((r) => (
              <li key={r.id}>
                <Link href="/cihazlar">
                  <span>
                    <b>{r.customer_name}</b>
                    <small>
                      {r.brand} {r.model}, {r.imei ?? "IMEI bekleniyor"}
                    </small>
                  </span>
                  <span style={{ textAlign: "right" }}>
                    {formatDate(r.requested_on)}
                    <small className={r.is_overdue ? "by-late" : undefined}>
                      {r.status === "waiting"
                        ? `${r.days_waiting ?? 0} gündür bekliyor`
                        : r.status === "arrived" && r.arrived_on
                          ? `Geldi ${formatDate(r.arrived_on)}`
                          : ""}
                    </small>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )
      ) : null}
      {reqs && reqs.total > reqs.rows.length ? <p className="by-count">Son {reqs.rows.length} talep gösteriliyor.</p> : null}
    </>
  ) : null;

  return (
    <div className="by-wrap">
      <Link href="/cihazlar" className="by-back">
        ← Cihaz talepleri
      </Link>
      <header className="by-head">
        <div>
          <h1>Bayiler</h1>
          <p className="by-sub">Cihazı getiren bayiler. Pasif bayi yeni talepte seçilemez.</p>
        </div>
        <div className="by-head-end">
          <Button variant="brand" onClick={() => openForm(null)}>
            Bayi ekle
          </Button>
        </div>
      </header>
      <div className="by-ws">
        <section className="by-pane" aria-label="Bayi listesi">
          <input
            className="input"
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Ad ya da telefon ara"
            aria-label="Bayi ara"
          />
          {dealers.length === 0 ? (
            <EmptyState title="Henüz bayi yok">Cihaz getiren bayileri buraya ekleyin.</EmptyState>
          ) : visible.length === 0 ? (
            <p className="by-count">Aramaya uyan bayi yok.</p>
          ) : (
            <>
              <table className="by-table" aria-label="Bayiler">
                <thead>
                  <tr>
                    <th>Ad</th>
                    <th>Telefon</th>
                    <th>Not</th>
                    <th>Durum</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((d) => (
                    <tr key={d.id} data-clickable="true" data-selected={d.id === selId} className={d.is_active ? undefined : "by-off"} onClick={() => openDetail(d)}>
                      <td>
                        <button type="button" className="by-name" aria-label={`${d.name} ayrıntı`}>
                          {d.name}
                        </button>
                      </td>
                      <td>{d.phone ? formatPhone(d.phone) : ""}</td>
                      <td>
                        <div className="by-note" title={d.note ?? undefined}>
                          {d.note ?? ""}
                        </div>
                      </td>
                      <td>{d.is_active ? "Aktif" : <Chip>Pasif</Chip>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <ul className="by-cards" aria-label="Bayi kartları">
                {visible.map((d) => (
                  <li key={d.id}>
                    <button type="button" className={`by-card${d.is_active ? "" : " by-off"}`} onClick={() => openDetail(d)}>
                      <b>
                        {d.name} {d.is_active ? null : <Chip>Pasif</Chip>}
                      </b>
                      <small>{d.phone ? formatPhone(d.phone) : "Telefon yok"}</small>
                      {d.note ? <small>{d.note}</small> : null}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="by-count">{visible.length} bayi</p>
        </section>

        <aside className="by-pane by-side" aria-label="Bayi ayrıntısı">
          {!mobile && form ? (
            formEl
          ) : !mobile && detail ? (
            detailEl
          ) : !mobile ? (
            <div className="by-empty-pane">
              <EmptyState title="Bir bayi seçin">Listeden bir bayiye tıklayın, talepleri burada görünür.</EmptyState>
            </div>
          ) : null}
        </aside>
      </div>
      {mobile ? (
        <BottomSheet open={!!form || !!detail} onClose={closeAll} title={form ? (form.id ? "Bayiyi düzenle" : "Bayi ekle") : (detail?.name ?? "Bayi")}>
          {form ? formEl : detailEl}
        </BottomSheet>
      ) : null}
    </div>
  );
}
