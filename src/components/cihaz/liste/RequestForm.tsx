"use client";

import { useEffect, useRef, useState } from "react";
import { Button, Input, Select, Textarea, useToast } from "@/components/ui";
import {
  lookupCustomersAction,
  quickAddDealerAction,
  saveRequestAction,
  suggestCatalogAction,
  type CustomerHit,
  type DealerOption,
} from "@/app/(app)/cihazlar/actions";
import { cleanImei, imeiError, OPERATORS, type Operator } from "@/lib/cihaz/model";
import { formatPhone } from "@/lib/format";
import type { DeviceRow, PrefillCustomer } from "./CihazWorkspace";

type Props = {
  /** Düzenlenen talep; yoksa yeni talep. */
  row: DeviceRow | null;
  prefill: PrefillCustomer | null;
  dealers: DealerOption[];
  today: string;
  onClose: () => void;
  onSaved: () => void;
  onDealerAdded: (d: DealerOption) => void;
};

type Picked = { id: string; name: string; phone: string };

/** Yeni talep ve düzenleme formu. Doğrulama DB'de (device_save_request); burada yalnız hızlı kontrol. */
export function RequestForm({ row, prefill, dealers, today, onClose, onSaved, onDealerAdded }: Props) {
  const toast = useToast();
  const [customer, setCustomer] = useState<Picked | null>(() => {
    if (row) return row.customer_id ? { id: row.customer_id, name: row.customer_name, phone: row.customer_phone } : null;
    return prefill ? { id: prefill.id, name: prefill.full_name, phone: prefill.phone } : null;
  });
  const [custQ, setCustQ] = useState("");
  const [hits, setHits] = useState<CustomerHit[] | null>(null);
  const [operator, setOperator] = useState<Operator | "">((row?.operator as Operator | undefined) ?? "");
  const [brand, setBrand] = useState(row?.brand ?? "");
  const [model, setModel] = useState(row?.model ?? "");
  const [sugg, setSugg] = useState<{ brand: string; model: string }[]>([]);
  const [imei, setImei] = useState(row?.imei ?? "");
  const [dealerId, setDealerId] = useState(row?.dealer_id ?? "");
  const [requestedOn, setRequestedOn] = useState(row?.requested_on ?? today);
  const [note, setNote] = useState(row?.note ?? "");
  const [addingDealer, setAddingDealer] = useState(false);
  const [dealerName, setDealerName] = useState("");
  const [dealerPhone, setDealerPhone] = useState("");
  const [dealerErr, setDealerErr] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const skipSugg = useRef(true);

  // Müşteri arama (debounce)
  useEffect(() => {
    const term = custQ.trim();
    if (term.length < 2) return;
    let live = true;
    const t = setTimeout(async () => {
      const r = await lookupCustomersAction(term);
      if (live) setHits(r.ok ? r.items : []);
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [custQ]);

  // Marka/model önerisi (debounce); öneri seçilince yeniden aranmaz
  useEffect(() => {
    if (skipSugg.current) {
      skipSugg.current = false;
      return;
    }
    const term = `${brand} ${model}`.trim();
    if (term.length < 2) return;
    let live = true;
    const t = setTimeout(async () => {
      const r = await suggestCatalogAction(term);
      if (live) setSugg(r.ok ? r.items.slice(0, 6) : []);
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [brand, model]);

  const dealerOptions = dealers.some((d) => d.id === dealerId) || !row
    ? dealers
    : [...dealers, { id: row.dealer_id, name: row.dealer_name }];
  const imeiErr = imeiError(imei);

  async function addDealer() {
    setDealerErr("");
    const r = await quickAddDealerAction({ name: dealerName, phone: dealerPhone });
    if (!r.ok) {
      setDealerErr(r.error);
      return;
    }
    onDealerAdded(r.dealer);
    setDealerId(r.dealer.id);
    setAddingDealer(false);
    setDealerName("");
    setDealerPhone("");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!customer) return setError("Müşteri seçin.");
    if (!operator) return setError("Operatör seçin.");
    if (!brand.trim() || !model.trim()) return setError("Marka ve model girin.");
    if (imeiErr) return setError(imeiErr);
    if (!dealerId) return setError("Bayi seçin.");
    setBusy(true);
    const r = await saveRequestAction({
      id: row?.id,
      customer_id: customer.id,
      operator,
      brand,
      model,
      imei: cleanImei(imei),
      dealer_id: dealerId,
      requested_on: requestedOn,
      note,
    });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    toast(row ? "Talep güncellendi." : "Talep açıldı.");
    onSaved();
  }

  return (
    <form className="cz-form" onSubmit={submit} noValidate>
      <div className="field">
        <span className="lbl">Müşteri</span>
        {customer ? (
          <div className="cz-picked">
            <span>
              <b>{customer.name}</b>
              {customer.phone ? <em>{formatPhone(customer.phone) || customer.phone}</em> : null}
            </span>
            <button type="button" className="cz-link" onClick={() => setCustomer(null)}>
              Değiştir
            </button>
          </div>
        ) : (
          <>
            <input
              className="input"
              type="search"
              value={custQ}
              onChange={(e) => {
                setCustQ(e.target.value);
                if (e.target.value.trim().length < 2) setHits(null);
              }}
              placeholder="Müşteri ara"
              aria-label="Müşteri ara"
              autoComplete="off"
              data-autofocus
            />
            <span className="hint">Ad ya da telefon numarasının tamamı</span>
            {hits ? (
              hits.length === 0 ? (
                <p className="cz-note">Eşleşen müşteri yok.</p>
              ) : (
                <ul className="cz-hits" aria-label="Müşteri sonuçları">
                  {hits.map((h) => (
                    <li key={h.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setCustomer({ id: h.id, name: h.full_name, phone: h.phone });
                          setHits(null);
                          setCustQ("");
                        }}
                      >
                        <b>{h.full_name}</b>
                        <em>{formatPhone(h.phone) || h.phone}</em>
                      </button>
                    </li>
                  ))}
                </ul>
              )
            ) : null}
          </>
        )}
      </div>

      <div className="field">
        <span className="lbl" id="cz-op-lbl">
          Operatör
        </span>
        <div className="cz-ops" role="group" aria-labelledby="cz-op-lbl">
          {OPERATORS.map((o) => (
            <button key={o.value} type="button" aria-pressed={operator === o.value} onClick={() => setOperator(o.value)}>
              {o.label}
            </button>
          ))}
        </div>
      </div>

      <div className="cz-two">
        <Input label="Marka" value={brand} onChange={(e) => setBrand(e.target.value)} maxLength={60} autoComplete="off" />
        <Input label="Model" value={model} onChange={(e) => setModel(e.target.value)} maxLength={100} autoComplete="off" />
      </div>
      {sugg.length > 0 ? (
        <ul className="cz-sugg" aria-label="Cihaz önerileri">
          {sugg.map((s) => (
            <li key={`${s.brand}|${s.model}`}>
              <button
                type="button"
                onClick={() => {
                  skipSugg.current = true;
                  setBrand(s.brand);
                  setModel(s.model);
                  setSugg([]);
                }}
              >
                {s.brand} {s.model}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <Input
        label="IMEI (sonradan da girilebilir)"
        value={imei}
        onChange={(e) => setImei(e.target.value)}
        inputMode="numeric"
        maxLength={19}
        autoComplete="off"
        error={imei && imeiErr ? imeiErr : undefined}
      />

      <div className="field">
        <Select label="Bayi" id="cz-dealer" value={dealerId} onChange={(e) => setDealerId(e.target.value)}>
          <option value="">Bayi seçin</option>
          {dealerOptions.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </Select>
        {!addingDealer ? (
          <button type="button" className="cz-link" onClick={() => setAddingDealer(true)}>
            Yeni bayi ekle
          </button>
        ) : (
          <div className="cz-quick" role="group" aria-label="Yeni bayi">
            <Input label="Bayi adı" value={dealerName} onChange={(e) => setDealerName(e.target.value)} maxLength={120} />
            <Input label="Telefon (isteğe bağlı)" value={dealerPhone} onChange={(e) => setDealerPhone(e.target.value)} inputMode="tel" />
            {dealerErr ? (
              <p className="cz-err" role="alert">
                {dealerErr}
              </p>
            ) : null}
            <div className="cz-row">
              <Button variant="soft" size="sm" onClick={() => setAddingDealer(false)}>
                Vazgeç
              </Button>
              <Button variant="ink" size="sm" onClick={addDealer} disabled={dealerName.trim().length < 2}>
                Bayiyi ekle
              </Button>
            </div>
          </div>
        )}
      </div>

      <Input label="Talep tarihi" type="date" value={requestedOn} max={today} onChange={(e) => setRequestedOn(e.target.value)} />
      <Textarea label="Not (isteğe bağlı)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} />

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
          {busy ? "Kaydediliyor" : row ? "Kaydet" : "Talebi kaydet"}
        </Button>
      </div>
    </form>
  );
}
