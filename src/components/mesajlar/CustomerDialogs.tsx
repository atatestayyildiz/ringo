"use client";

import { useEffect, useRef, useState } from "react";
import { addCustomerFromThread } from "@/app/(app)/mesajlar/actions";
import { AppointmentDialog, type AppointmentValue } from "@/components/musteri/AppointmentDialog";
import { Button, Input, Modal } from "@/components/ui";
import { formatPhone } from "@/lib/format";
import { toUserMessage } from "@/lib/errors";
import { createClient } from "@/lib/supabase/client";
import { customerSearchFilter, validateAddForm } from "./customer";

const SAVE_FAILED = "Kayıt tamamlanamadı. Bağlantınızı kontrol edip tekrar deneyin.";

/** "Müşteri olarak ekle ve randevu ver": ad + telefon + randevu günü/saati, tek kayıt. */
export function AddCustomerDialog({
  open,
  threadId,
  defaultName,
  suggestedPhone,
  onClose,
  onDone,
  onLinkExisting,
}: {
  open: boolean;
  threadId: string;
  defaultName: string;
  suggestedPhone: string | null;
  onClose: () => void;
  onDone: (customer: { id: string; fullName: string }) => void;
  /** Telefon kayıtlıysa: konuşmayı mevcut müşteriye bağla. Hata metni döner (başarıda null). */
  onLinkExisting: (customerId: string) => Promise<string | null>;
}) {
  // İçerik yalnız açıkken kurulur; her açılışta alanlar baştan dolar.
  return open ? (
    <Inner
      threadId={threadId}
      defaultName={defaultName}
      suggestedPhone={suggestedPhone}
      onClose={onClose}
      onDone={onDone}
      onLinkExisting={onLinkExisting}
    />
  ) : null;
}

function Inner({
  threadId,
  defaultName,
  suggestedPhone,
  onClose,
  onDone,
  onLinkExisting,
}: {
  threadId: string;
  defaultName: string;
  suggestedPhone: string | null;
  onClose: () => void;
  onDone: (customer: { id: string; fullName: string }) => void;
  onLinkExisting: (customerId: string) => Promise<string | null>;
}) {
  const [fullName, setFullName] = useState(defaultName);
  const [phone, setPhone] = useState(suggestedPhone ? formatPhone(suggestedPhone) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [existingId, setExistingId] = useState<string | null>(null);

  async function save(v: AppointmentValue) {
    const formErr = validateAddForm({ fullName, phone });
    if (formErr) {
      setError(formErr);
      setExistingId(null);
      return;
    }
    setBusy(true);
    setError(undefined);
    setExistingId(null);
    try {
      const res = await addCustomerFromThread(threadId, { fullName, phone, day: v.day, time: v.time });
      if (res.ok) {
        onDone({ id: res.customerId, fullName: fullName.trim() });
        return;
      }
      setError(res.error);
      setExistingId(res.existingCustomerId ?? null);
    } catch {
      setError(SAVE_FAILED);
    } finally {
      setBusy(false);
    }
  }

  async function linkExisting(id: string) {
    setBusy(true);
    const err = await onLinkExisting(id);
    setBusy(false);
    if (err) setError(err);
  }

  return (
    <AppointmentDialog
      open
      onClose={() => (busy ? undefined : onClose())}
      onConfirm={(v) => void save(v)}
      title="Müşteri olarak ekle ve randevu ver"
      submitLabel="Ekle ve kaydet"
      busy={busy}
      error={error}
      extra={
        <>
          <Input
            label="Ad soyad"
            value={fullName}
            maxLength={120}
            autoComplete="off"
            onChange={(e) => {
              setFullName(e.target.value);
              setError(undefined);
              setExistingId(null);
            }}
          />
          <Input
            label="Telefon"
            type="tel"
            inputMode="tel"
            value={phone}
            placeholder="05XX XXX XX XX"
            hint={suggestedPhone ? "Numara mesajlardan alındı, doğruysa devam edin." : "Messenger telefon vermez; müşteriden alın."}
            autoComplete="off"
            onChange={(e) => {
              setPhone(e.target.value);
              setError(undefined);
              setExistingId(null);
            }}
          />
        </>
      }
      errorExtra={
        existingId ? (
          <div className="msg-dlg-actions">
            <Button variant="soft" disabled={busy} onClick={() => void linkExisting(existingId)}>
              Mevcut müşteriye bağla
            </Button>
          </div>
        ) : null
      }
    />
  );
}

type Found = { id: string; full_name: string; phone: string | null };

/** "Mevcut müşteriye bağla": ad ya da telefonla ara (kullanıcının görebildiği müşteriler), seç. */
export function LinkCustomerDialog({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  /** Seçilen müşteriyle bağla. Hata metni döner (başarıda null). */
  onPick: (customer: { id: string; fullName: string }) => Promise<string | null>;
}) {
  return (
    <Modal open={open} onClose={onClose} title="Mevcut müşteriye bağla">
      {open ? <LinkBody onPick={onPick} /> : null}
    </Modal>
  );
}

function LinkBody({ onPick }: { onPick: (customer: { id: string; fullName: string }) => Promise<string | null> }) {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Found[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const seq = useRef(0);

  useEffect(() => {
    const filter = customerSearchFilter(q);
    const my = ++seq.current;
    if (!filter) {
      // Sorgu boşalınca sonuç listesi temizlenir (zamanlayıcı geri çağrısında, efekt gövdesinde değil).
      const t = window.setTimeout(() => {
        if (my === seq.current) {
          setRows([]);
          setLoading(false);
        }
      }, 0);
      return () => window.clearTimeout(t);
    }
    const t = window.setTimeout(async () => {
      setLoading(true);
      const { data, error: err } = await createClient()
        .from("customers")
        .select("id, full_name, phone")
        .or(filter)
        .order("full_name")
        .limit(20);
      if (my !== seq.current) return;
      setLoading(false);
      if (err) {
        setError(toUserMessage(err));
        setRows([]);
        return;
      }
      setError(undefined);
      setRows((data ?? []) as Found[]);
    }, 300);
    return () => window.clearTimeout(t);
  }, [q]);

  async function pick(c: Found) {
    setBusy(true);
    setError(undefined);
    const err = await onPick({ id: c.id, fullName: c.full_name });
    setBusy(false);
    if (err) setError(err);
  }

  const searched = customerSearchFilter(q) !== null;

  return (
    <div className="msg-link">
      <Input
        label="Ad ya da telefon"
        value={q}
        autoComplete="off"
        data-autofocus=""
        placeholder="Ayşe ya da 0555"
        onChange={(e) => setQ(e.target.value)}
      />
      {error ? (
        <div className="form-error" role="alert">
          {error}
        </div>
      ) : null}
      <ul className="msg-link-list" aria-label="Müşteriler" aria-busy={loading}>
        {rows.map((c) => (
          <li key={c.id}>
            <button type="button" disabled={busy} onClick={() => void pick(c)}>
              <b>{c.full_name}</b>
              <span>{formatPhone(c.phone)}</span>
            </button>
          </li>
        ))}
      </ul>
      {searched && !loading && rows.length === 0 && !error ? <p className="msg-note">Eşleşen müşteri yok.</p> : null}
      {!searched ? <p className="msg-note">Aramak için ad ya da en az 3 rakam yazın.</p> : null}
    </div>
  );
}
