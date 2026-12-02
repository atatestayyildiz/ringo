"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { partyHistoryAction, savePartyAction } from "@/app/(app)/stok/cariler/actions";
import a from "@/components/ayarlar/ayarlar.module.css";
import s from "@/components/profil/profil.module.css";
import { Button, Card, Chip, EmptyState, Input, Modal, Select, Sheet, Switch, Textarea, useToast } from "@/components/ui";
import { formatDay, formatTl, KIND_LABEL, PAYMENT_LABEL, type HistoryItem, type PartyHistory, type PartyRow } from "./shared";

const FAILED = "İşlem tamamlanamadı. Bağlantınızı kontrol edip tekrar deneyin.";

type Form = { id: string | null; kind: PartyRow["kind"]; name: string; phone: string; note: string; is_active: boolean };

function HistoryList({
  title,
  empty,
  items,
}: {
  title: string;
  empty: string;
  items: {
    key: string;
    day: string;
    total: number;
    payment: string;
    count: number;
    status: string;
    summary: string | null;
    lines: HistoryItem[];
  }[];
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <section style={{ marginTop: 18 }}>
      <h3 style={{ fontSize: 15, fontWeight: 650, marginBottom: 8 }}>{title}</h3>
      {items.length === 0 ? (
        <p className={s.sub}>{empty}</p>
      ) : (
        <ul className={a.list} aria-label={title}>
          {items.map((it) => (
            <li key={it.key} className={`${a.member} ${it.status === "cancelled" ? a.inactive : ""}`}>
              <div className={a.memberTop}>
                <div className={a.who}>
                  <b>
                    {formatDay(it.day)}
                    {it.status === "cancelled" ? <Chip className={a.off}>İptal</Chip> : null}
                  </b>
                  <small>
                    {it.summary || `${it.count} kalem`}, {PAYMENT_LABEL[it.payment] ?? it.payment}
                  </small>
                </div>
                <b style={{ textDecoration: it.status === "cancelled" ? "line-through" : undefined }}>{formatTl(it.total)}</b>
              </div>
              {it.lines.length > 0 ? (
                <div style={{ marginTop: 6 }}>
                  <Button
                    size="sm"
                    variant="soft"
                    aria-expanded={openId === it.key}
                    onClick={() => setOpenId(openId === it.key ? null : it.key)}
                  >
                    {openId === it.key ? "Kalemleri gizle" : "Kalemleri göster"}
                  </Button>
                  {openId === it.key ? (
                    <ul aria-label="Kalemler" style={{ listStyle: "none", padding: 0, margin: "8px 0 0" }}>
                      {it.lines.map((l, i) => (
                        <li key={i} className={s.sub} style={{ display: "flex", justifyContent: "space-between", gap: 12, margin: "4px 0" }}>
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

/** /stok/cariler: liste, arama, ekle/düzenle ve cari ayrıntısı (aldıkları ve sattıkları). */
export function CariListe({ parties, q, more, openId }: { parties: PartyRow[]; q: string; more: boolean; openId?: string }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [form, setForm] = useState<Form | null>(null);
  const [formError, setFormError] = useState<string | undefined>();
  const [detail, setDetail] = useState<PartyRow | null>(null);
  const [history, setHistory] = useState<PartyHistory | null>(null);
  const [historyError, setHistoryError] = useState<string | undefined>();
  const autoOpened = useRef(false);

  const openForm = (p: PartyRow | null) => {
    setFormError(undefined);
    setForm(
      p
        ? { id: p.id, kind: p.kind, name: p.name, phone: p.phone ?? "", note: p.note ?? "", is_active: p.is_active }
        : { id: null, kind: "firm", name: "", phone: "", note: "", is_active: true },
    );
  };

  const openDetail = (p: PartyRow) => {
    setDetail(p);
    setHistory(null);
    setHistoryError(undefined);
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
      setDetail(null);
    });
  };

  return (
    <Card>
      <div className={a.head}>
        <form method="get" role="search" style={{ display: "flex", gap: 8, flex: "1 1 260px", maxWidth: 420 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <Input label="" name="q" type="search" defaultValue={q} placeholder="Ad ya da telefon ara" aria-label="Cari ara" />
          </div>
          <Button type="submit" variant="soft">
            Ara
          </Button>
        </form>
        <Button variant="brand" onClick={() => openForm(null)}>
          Cari ekle
        </Button>
      </div>

      {parties.length === 0 ? (
        <EmptyState title={q ? "Eşleşen cari yok" : "Henüz cari yok"}>
          {q ? "Aramayı değiştirip tekrar deneyin." : "Tedarikçi ve toptan alıcıları buraya ekleyin."}
        </EmptyState>
      ) : (
        <ul className={a.list} aria-label="Cariler">
          {parties.map((p) => (
            <li key={p.id} className={`${a.member} ${p.is_active ? "" : a.inactive}`}>
              <div className={a.memberTop}>
                <div className={a.who}>
                  <b>
                    {p.name}
                    <Chip>{KIND_LABEL[p.kind]}</Chip>
                    {!p.is_active ? <Chip className={a.off}>Pasif</Chip> : null}
                  </b>
                  <small>{[p.phone, p.note].filter(Boolean).join(", ") || "Telefon ve not yok"}</small>
                </div>
                <div className={a.controls}>
                  <Button size="sm" variant="soft" aria-label={`${p.name} ayrıntı`} onClick={() => openDetail(p)}>
                    Ayrıntı
                  </Button>
                  <Button size="sm" variant="soft" aria-label={`${p.name} düzenle`} onClick={() => openForm(p)}>
                    Düzenle
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {more ? <p className={s.sub}>İlk 200 cari gösteriliyor. Aramayı daraltın.</p> : null}

      <Sheet open={detail !== null} onClose={() => setDetail(null)} title={detail?.name ?? "Cari"}>
        {detail ? (
          <div>
            <p className={s.sub} style={{ marginTop: 0 }}>
              {KIND_LABEL[detail.kind]}
              {detail.phone ? `, ${detail.phone}` : ""}
              {detail.note ? `, ${detail.note}` : ""}
            </p>
            <Button
              size="sm"
              variant="soft"
              onClick={() => {
                setDetail(null);
                openForm(detail);
              }}
            >
              Düzenle
            </Button>
            {historyError ? (
              <div className="form-error" role="alert" style={{ marginTop: 14 }}>
                {historyError}
              </div>
            ) : null}
            {!history && !historyError ? <p className={s.sub}>Yükleniyor...</p> : null}
            {history ? (
              <>
                <HistoryList
                  title="Aldıklarımız"
                  empty="Bu cariden alış yok."
                  items={history.purchases.map((x) => ({
                    key: x.purchase_id,
                    day: x.purchased_on,
                    total: x.total,
                    payment: x.payment_method,
                    count: x.line_count,
                    status: x.status,
                    summary: x.items_summary,
                    lines: x.items ?? [],
                  }))}
                />
                <HistoryList
                  title="Sattıklarımız"
                  empty="Bu cariye satış yok."
                  items={history.sales.map((x) => ({
                    key: x.sale_id,
                    day: x.sold_on,
                    total: x.total,
                    payment: x.payment_method,
                    count: x.line_count,
                    status: x.status,
                    summary: x.items_summary,
                    lines: x.items ?? [],
                  }))}
                />
              </>
            ) : null}
          </div>
        ) : null}
      </Sheet>

      <Modal open={form !== null} onClose={() => (pending ? undefined : setForm(null))} title={form?.id ? "Cariyi düzenle" : "Cari ekle"}>
        {form ? (
          <form
            className={a.formStack}
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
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
            <div className="modal-foot">
              <Button variant="soft" onClick={() => setForm(null)} disabled={pending}>
                Vazgeç
              </Button>
              <Button type="submit" variant="brand" disabled={pending}>
                Kaydet
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>
    </Card>
  );
}
