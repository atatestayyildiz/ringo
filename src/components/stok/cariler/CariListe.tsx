"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { partyHistoryAction, savePartyAction } from "@/app/(app)/stok/cariler/actions";
import { StokHead } from "@/components/stok/StokHead";
import { Button, Chip, EmptyState, Input, Select, Switch, Textarea, useToast } from "@/components/ui";
import { formatDay, formatTl, KIND_LABEL, PAYMENT_LABEL, type HistoryItem, type PartyHistory, type PartyRow } from "./shared";
import "./cariler.css";

const FAILED = "İşlem tamamlanamadı. Bağlantınızı kontrol edip tekrar deneyin.";

type Form = { id: string | null; kind: PartyRow["kind"]; name: string; phone: string; note: string; is_active: boolean };
type Entry = {
  id: string;
  day: string;
  total: number;
  payment: string;
  count: number;
  status: string;
  summary: string | null;
  lines: HistoryItem[];
};

function HistoryList({ title, empty, items }: { title: string; empty: string; items: Entry[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <section>
      <h3 style={{ fontSize: 14, fontWeight: 700, margin: "0 0 4px" }}>{title}</h3>
      {items.length === 0 ? (
        <p className="stk-empty" style={{ padding: "8px 0", textAlign: "left" }}>
          {empty}
        </p>
      ) : (
        <ul className="cr-tx" aria-label={title}>
          {items.map((it) => (
            <li key={it.id}>
              <div className="cr-tx-top">
                <div>
                  <b style={{ whiteSpace: "normal" }}>
                    {formatDay(it.day)} {it.status === "cancelled" ? <Chip>İptal</Chip> : null}
                  </b>
                  <small>
                    {it.summary || `${it.count} kalem`}, {PAYMENT_LABEL[it.payment] ?? it.payment}
                  </small>
                </div>
                <b style={{ textDecoration: it.status === "cancelled" ? "line-through" : undefined }}>{formatTl(it.total)}</b>
              </div>
              {it.lines.length > 0 ? (
                <div style={{ marginTop: 4 }}>
                  <Button size="sm" variant="soft" aria-expanded={openId === it.id} onClick={() => setOpenId(openId === it.id ? null : it.id)}>
                    {openId === it.id ? "Kalemleri gizle" : "Kalemleri göster"}
                  </Button>
                  {openId === it.id ? (
                    <ul aria-label="Kalemler" className="cr-lines">
                      {it.lines.map((l, i) => (
                        <li key={i}>
                          <span>
                            {l.brand} {l.model}
                            {l.serial ? `, ${l.serial}` : l.qty ? `, ${l.qty} adet` : ""}
                          </span>
                          <span>{formatTl(l.amount)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const sumOk = (xs: { total: number; status: string }[]) =>
  xs.filter((x) => x.status !== "cancelled").reduce((n, x) => n + Number(x.total || 0), 0);

/** /stok/cariler: masaüstünde liste + sağ ayrıntı/form bölmesi; mobilde tek sütun. */
export function CariListe({ parties, q, more, openId }: { parties: PartyRow[]; q: string; more: boolean; openId?: string }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [form, setForm] = useState<Form | null>(null);
  const [formError, setFormError] = useState<string | undefined>();
  const [selId, setSelId] = useState<string | null>(null);
  const [history, setHistory] = useState<PartyHistory | null>(null);
  const [historyError, setHistoryError] = useState<string | undefined>();
  const [text, setText] = useState(q);
  const [kindF, setKindF] = useState<"" | PartyRow["kind"]>("");
  const [statusF, setStatusF] = useState<"" | "active" | "passive">("");
  const autoOpened = useRef(false);
  const paneRef = useRef<HTMLElement>(null);

  const detail = useMemo(() => parties.find((p) => p.id === selId) ?? null, [parties, selId]);

  const visible = useMemo(() => {
    const t = text.trim().toLocaleLowerCase("tr");
    const digits = t.replace(/\D/g, "");
    return parties.filter((p) => {
      if (kindF && p.kind !== kindF) return false;
      if (statusF === "active" && !p.is_active) return false;
      if (statusF === "passive" && p.is_active) return false;
      if (!t) return true;
      return p.name.toLocaleLowerCase("tr").includes(t) || (digits.length >= 3 && (p.phone ?? "").replace(/\D/g, "").includes(digits));
    });
  }, [parties, text, kindF, statusF]);

  const openForm = (p: PartyRow | null) => {
    setFormError(undefined);
    setForm(
      p
        ? { id: p.id, kind: p.kind, name: p.name, phone: p.phone ?? "", note: p.note ?? "", is_active: p.is_active }
        : { id: null, kind: "firm", name: "", phone: "", note: "", is_active: true },
    );
    if (!p) setSelId(null);
  };

  const openDetail = (p: PartyRow) => {
    setForm(null);
    setSelId(p.id);
    setHistory(null);
    setHistoryError(undefined);
    if (typeof window !== "undefined" && window.matchMedia("(max-width: 1180px)").matches) {
      setTimeout(() => paneRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    }
    start(async () => {
      let res;
      try {
        res = await partyHistoryAction(p.id);
      } catch {
        res = { ok: false as const, error: FAILED };
      }
      if (res.ok) setHistory(res.history);
      else setHistoryError(res.error);
    });
  };

  // ?acik=<id>: ilgili carinin ayrıntısı sayfa açılınca bir kez açılır
  useEffect(() => {
    if (autoOpened.current || !openId) return;
    const p = parties.find((x) => x.id === openId);
    if (!p) return;
    autoOpened.current = true;
    queueMicrotask(() => openDetail(p));
  }, [openId, parties]);

  const save = () => {
    if (!form) return;
    const f = form;
    if (!f.name.trim()) {
      setFormError("Cari adı boş olamaz.");
      return;
    }
    start(async () => {
      let res;
      try {
        res = await savePartyAction({ ...f, id: f.id ?? undefined });
      } catch {
        res = { ok: false as const, error: FAILED };
      }
      if (!res.ok) {
        setFormError(res.error);
        return;
      }
      toast(f.id ? "Cari güncellendi." : "Cari eklendi.");
      setForm(null);
    });
  };

  const pill = (label: string, on: boolean, set: () => void) => (
    <button type="button" aria-pressed={on} onClick={set}>
      {label}
    </button>
  );

  const toEntries = (kind: "p" | "s"): Entry[] =>
    kind === "p"
      ? (history?.purchases ?? []).map((x) => ({
          id: x.purchase_id,
          day: x.purchased_on,
          total: x.total,
          payment: x.payment_method,
          count: x.line_count,
          status: x.status,
          summary: x.items_summary,
          lines: x.items ?? [],
        }))
      : (history?.sales ?? []).map((x) => ({
          id: x.sale_id,
          day: x.sold_on,
          total: x.total,
          payment: x.payment_method,
          count: x.line_count,
          status: x.status,
          summary: x.items_summary,
          lines: x.items ?? [],
        }));

  return (
    <>
      <StokHead
        title="Cariler"
        sub="Tedarikçi ve toptan alıcılar tek listede. Bir cari hem satabilir hem alabilir."
        actions={
          <Button variant="brand" onClick={() => openForm(null)}>
            Cari ekle
          </Button>
        }
      />
      <div className="stk-ws-2">
        <section className="stk-pane stk-fill cr-list" aria-label="Cari listesi">
          <div className="cr-bar">
            <form method="get" role="search" className="cr-search">
              <input
                className="input"
                type="search"
                name="q"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Ad ya da telefon ara"
                aria-label="Cari ara"
              />
              <Button type="submit" variant="soft">
                Ara
              </Button>
            </form>
            <div className="cr-filters">
              <div className="cr-seg" role="group" aria-label="Tür süzgeci">
                {pill("Tümü", kindF === "", () => setKindF(""))}
                {pill("Firma", kindF === "firm", () => setKindF("firm"))}
                {pill("Kişi", kindF === "person", () => setKindF("person"))}
              </div>
              <div className="cr-seg" role="group" aria-label="Durum süzgeci">
                {pill("Aktif ve pasif", statusF === "", () => setStatusF(""))}
                {pill("Aktif", statusF === "active", () => setStatusF("active"))}
                {pill("Pasif", statusF === "passive", () => setStatusF("passive"))}
              </div>
            </div>
          </div>
          {parties.length === 0 ? (
            <EmptyState title={q ? "Eşleşen cari yok" : "Henüz cari yok"}>
              {q ? "Aramayı değiştirip tekrar deneyin." : "Tedarikçi ve toptan alıcıları buraya ekleyin."}
            </EmptyState>
          ) : visible.length === 0 ? (
            <p className="stk-empty">Süzgece uyan cari yok.</p>
          ) : (
            <div className="stk-scroll">
              <table className="stk-table cr-table" aria-label="Cariler">
                <thead>
                  <tr>
                    <th>Ad</th>
                    <th>Tür</th>
                    <th>Telefon</th>
                    <th>Not</th>
                    <th>Durum</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((p) => (
                    <tr
                      key={p.id}
                      data-clickable="true"
                      data-selected={p.id === selId}
                      className={p.is_active ? undefined : "cr-off"}
                      onClick={() => openDetail(p)}
                    >
                      <td>
                        <button type="button" className="cr-name" aria-label={`${p.name} ayrıntı`}>
                          {p.name}
                        </button>
                      </td>
                      <td>{KIND_LABEL[p.kind]}</td>
                      <td>{p.phone ?? ""}</td>
                      <td>
                        <div className="cr-note" title={p.note ?? undefined}>
                          {p.note ?? ""}
                        </div>
                      </td>
                      <td>{p.is_active ? "Aktif" : <Chip>Pasif</Chip>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="cr-count">
            {visible.length} cari{more ? ", ilk 200 gösteriliyor, aramayı daraltın" : ""}
          </p>
        </section>

        <aside ref={paneRef} className="stk-pane stk-pane-sticky stk-fill" aria-label="Cari ayrıntısı">
          {form ? (
            <form
              className="cr-form"
              aria-label={form.id ? "Cariyi düzenle" : "Cari ekle"}
              onSubmit={(e) => {
                e.preventDefault();
                save();
              }}
            >
              <h2 className="stk-pane-title" style={{ fontSize: 16 }}>
                {form.id ? "Cariyi düzenle" : "Cari ekle"}
              </h2>
              <Input label="Ad" value={form.name} maxLength={80} data-autofocus="" onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <Select label="Tür" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as PartyRow["kind"] })}>
                <option value="firm">Firma</option>
                <option value="person">Kişi</option>
              </Select>
              <Input label="Telefon" type="tel" inputMode="tel" value={form.phone} maxLength={20} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              <Textarea label="Not" rows={3} value={form.note} maxLength={500} onChange={(e) => setForm({ ...form, note: e.target.value })} />
              <Switch label="Aktif" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
              {formError ? (
                <div className="form-error" role="alert">
                  {formError}
                </div>
              ) : null}
              <div className="cr-form-foot">
                <Button variant="soft" onClick={() => setForm(null)} disabled={pending}>
                  Vazgeç
                </Button>
                <Button type="submit" variant="brand" disabled={pending}>
                  Kaydet
                </Button>
              </div>
            </form>
          ) : detail ? (
            <>
              <div className="cr-pane-head">
                <h2>{detail.name}</h2>
                <Button size="sm" variant="soft" onClick={() => openForm(detail)}>
                  Düzenle
                </Button>
              </div>
              <div className="stk-scroll" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <dl className="cr-info">
                  <dt>Tür</dt>
                  <dd>{KIND_LABEL[detail.kind]}</dd>
                  <dt>Telefon</dt>
                  <dd>{detail.phone || "Yok"}</dd>
                  <dt>Durum</dt>
                  <dd>{detail.is_active ? "Aktif" : "Pasif"}</dd>
                  <dt>Not</dt>
                  <dd>{detail.note || "Yok"}</dd>
                </dl>
                {historyError ? (
                  <div className="form-error" role="alert">
                    {historyError}
                  </div>
                ) : null}
                {!history && !historyError ? <p className="cr-count">Yükleniyor...</p> : null}
                {history ? (
                  <>
                    <div className="stk-kpis">
                      <div className="stk-kpi">
                        <span>Toplam alınan</span>
                        <strong>{formatTl(sumOk(history.purchases))}</strong>
                      </div>
                      <div className="stk-kpi">
                        <span>Toplam satılan</span>
                        <strong>{formatTl(sumOk(history.sales))}</strong>
                      </div>
                    </div>
                    <HistoryList title="Aldıklarımız" empty="Bu cariden alış yok." items={toEntries("p")} />
                    <HistoryList title="Sattıklarımız" empty="Bu cariye satış yok." items={toEntries("s")} />
                  </>
                ) : null}
              </div>
            </>
          ) : (
            <div className="cr-empty-pane">
              <EmptyState title="Bir cari seçin">Listeden bir cariye tıklayın, alış ve satış geçmişi burada görünür.</EmptyState>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
