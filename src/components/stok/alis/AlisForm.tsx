"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  createPurchaseAction,
  newCardAction,
  quickPartyAction,
  searchCustomersAction,
  type PurchaseInput,
} from "@/app/(app)/stok/alis/actions";
import { OperatorLogo } from "@/components/ui/OperatorLogo";
import { Button, Input, Segmented, useToast } from "@/components/ui";
import { formatTL } from "@/lib/stok/format";
import { emptyLine, checkLine, lineCategory, lineOk, lineTotal, LineCard, type Line, type LineCtx } from "./LineCard";
import { SearchPick } from "./SearchPick";
import {
  fold,
  parseAmount,
  splitLineError,
  type AlisCategory,
  type AlisCustomer,
  type AlisParty,
  type AlisProduct,
  type FieldDef,
  type Source,
} from "./shared";
import "./alis.css";

const FAILED = "İşlem tamamlanamadı. Bağlantınızı kontrol edip tekrar deneyin.";
const OPERATORS = [
  { code: "VF", name: "Vodafone" },
  { code: "TC", name: "Turkcell" },
  { code: "TT", name: "Türk Telekom" },
] as const;

export function AlisForm({
  categories,
  products: initialProducts,
  fields,
  parties: initialParties,
  today,
  initialSource,
  initialCustomer,
}: {
  categories: AlisCategory[];
  products: AlisProduct[];
  fields: FieldDef[];
  parties: AlisParty[];
  today: string;
  initialSource: Source | null;
  initialCustomer: AlisCustomer | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const seq = useRef(1);
  const nextKey = () => `l${seq.current++}`;

  const [source, setSource] = useState<Source | null>(initialSource);
  const [products, setProducts] = useState(initialProducts);
  const [parties, setParties] = useState(initialParties);
  const [lines, setLines] = useState<Line[]>(() => [emptyLine("l0")]);

  // Müşteri (hat)
  const [customer, setCustomer] = useState<AlisCustomer | null>(initialCustomer);
  const [custQ, setCustQ] = useState("");
  const [custItems, setCustItems] = useState<AlisCustomer[]>([]);
  const [custLoading, setCustLoading] = useState(false);
  const [custError, setCustError] = useState<string | undefined>();

  // Cari (tedarikçi)
  const [partyId, setPartyId] = useState("");
  const [partyQ, setPartyQ] = useState("");
  const [quick, setQuick] = useState<{ kind: "firm" | "person"; name: string; phone: string; error?: string } | null>(null);
  const [quickPending, startQuick] = useTransition();

  // Başlık
  const [payment, setPayment] = useState<"cash" | "card">("cash");
  const [date, setDate] = useState(today);
  const [operator, setOperator] = useState("");
  const [instTotal, setInstTotal] = useState("");
  const [instMonths, setInstMonths] = useState("");
  const [note, setNote] = useState("");

  const [attempted, setAttempted] = useState(false);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | undefined>();

  const ctx: LineCtx = useMemo(
    () => ({ source: source ?? "supplier", categories, products, fields }),
    [source, categories, products, fields],
  );

  // Müşteri araması (sunucu, kısa gecikmeli)
  useEffect(() => {
    if (source !== "line" || customer) return;
    const term = custQ.trim();
    let cancelled = false;
    const t = setTimeout(async () => {
      if (term.length < 2) {
        setCustItems([]);
        setCustLoading(false);
        return;
      }
      setCustLoading(true);
      try {
        const res = await searchCustomersAction(term);
        if (cancelled) return;
        if (res.ok) {
          setCustItems(res.items);
          setCustError(undefined);
        } else {
          setCustItems([]);
          setCustError(res.error);
        }
      } catch {
        if (!cancelled) setCustError(FAILED);
      } finally {
        if (!cancelled) setCustLoading(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [custQ, customer, source]);

  const partyItems = useMemo(() => {
    const t = fold(partyQ);
    const digits = partyQ.replace(/\D/g, "");
    return parties
      .filter((p) => !t || fold(p.name).includes(t) || (digits.length >= 3 && (p.phone ?? "").includes(digits)))
      .slice(0, 8)
      .map((p) => ({ id: p.id, title: p.name, sub: p.phone ?? (p.kind === "firm" ? "Firma" : "Kişi") }));
  }, [parties, partyQ]);
  const party = parties.find((p) => p.id === partyId) ?? null;

  const total = lines.reduce((s, l) => s + lineTotal(l, ctx), 0);
  const deviceCount = lines.reduce((s, l) => {
    const c = lineCategory(l, ctx);
    if (!c) return s;
    return s + (c.tracking === "qty" ? (Number.isInteger(Number(l.qty)) ? Number(l.qty) : 0) : 1);
  }, 0);

  const pickSource = (s: Source) => {
    if (s === source) return;
    setSource(s);
    setLines([emptyLine(nextKey())]);
    setServerErrors({});
    setFormError(undefined);
    setAttempted(false);
    if (s === "supplier") setCustomer(null);
  };

  const patchLine = (key: string, patch: Partial<Line>) => {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
    setServerErrors((e) => {
      if (!e[key]) return e;
      const n = { ...e };
      delete n[key];
      return n;
    });
  };

  const addQuickParty = () => {
    if (!quick) return;
    if (!quick.name.trim()) return setQuick({ ...quick, error: "Cari adı boş olamaz." });
    const q = quick;
    startQuick(async () => {
      let res;
      try {
        res = await quickPartyAction({ kind: q.kind, name: q.name, phone: q.phone });
      } catch {
        res = { ok: false as const, error: FAILED };
      }
      if (!res.ok) return setQuick({ ...q, error: res.error });
      setParties((ps) => [...ps, res.party].sort((a, b) => a.name.localeCompare(b.name, "tr")));
      setPartyId(res.party.id);
      setPartyQ("");
      setQuick(null);
      toast("Cari eklendi.");
    });
  };

  // Başlık sorunları
  const headerProblems = useMemo(() => {
    const p: Record<string, string> = {};
    if (source === "line" && !customer) p.customer = "Müşteri seçin.";
    if (source === "supplier" && !partyId) p.party = "Tedarikçi (cari) seçin.";
    if (!date) p.date = "Tarih seçin.";
    else if (date > today) p.date = "Tarih bugünden ileri olamaz.";
    if (source === "line") {
      if (instTotal.trim() && (parseAmount(instTotal) === null || parseAmount(instTotal) === 0)) p.instTotal = "Geçerli bir tutar girin.";
      if (instMonths.trim()) {
        const m = Number(instMonths);
        if (!Number.isInteger(m) || m < 1 || m > 60) p.instMonths = "1 ile 60 arası bir ay sayısı girin.";
      }
    }
    return p;
  }, [source, customer, partyId, date, today, instTotal, instMonths]);

  const submit = () => {
    if (!source) return;
    setAttempted(true);
    setFormError(undefined);
    setServerErrors({});
    const checks = lines.map((l) => checkLine(l, ctx));
    if (Object.keys(headerProblems).length || !checks.every(lineOk)) {
      setFormError("Kırmızı işaretli alanları düzeltin.");
      return;
    }
    const src = source;
    const snapshot = lines;
    start(async () => {
      // 1) yeni kartları kaydet
      const resolved: Line[] = [];
      const newProducts: AlisProduct[] = [];
      const created = new Map<string, AlisProduct>();
      for (const l of snapshot) {
        if (l.mode !== "new") {
          resolved.push(l);
          continue;
        }
        let res;
        try {
          res = await newCardAction({
            category_id: l.newCat,
            brand: l.newBrand,
            model: l.newModel,
            attrs: l.newAttrs,
          });
        } catch {
          res = { ok: false as const, error: FAILED };
        }
        if (!res.ok) {
          // O ana kadar kaydedilen kartlar listede kalsın; satırlar kayıtlı karta çevrilsin.
          setProducts((ps) => [...ps, ...newProducts]);
          setLines((ls) =>
            ls.map((x) => (created.has(x.key) ? { ...x, mode: "pick", productId: created.get(x.key)!.id } : x)),
          );
          setServerErrors({ [l.key]: res.error });
          return;
        }
        newProducts.push(res.product);
        created.set(l.key, res.product);
        resolved.push({ ...l, mode: "pick", productId: res.product.id });
      }
      if (newProducts.length) {
        setProducts((ps) => [...ps, ...newProducts]);
        setLines(resolved);
      }

      // 2) alışı kaydet
      const allProducts = [...products, ...newProducts];
      const rctx: LineCtx = { ...ctx, products: allProducts };
      const payload: PurchaseInput = {
        header: {
          source: src,
          payment_method: payment,
          purchased_on: date,
          ...(note.trim() ? { note: note.trim() } : {}),
          ...(src === "line"
            ? {
                customer_id: customer?.id,
                ...(operator ? { operator } : {}),
                ...(parseAmount(instTotal) ? { installment_total: parseAmount(instTotal) as number } : {}),
                ...(instMonths.trim() ? { installment_months: Number(instMonths) } : {}),
              }
            : { party_id: partyId }),
        },
        lines: resolved.map((l) => {
          const c = lineCategory(l, rctx);
          const base = { product_id: l.productId, unit_cost: parseAmount(l.cost) as number };
          if (c?.tracking === "qty") return { ...base, qty: Number(l.qty) };
          return {
            ...base,
            serial: l.serial.trim(),
            ...(l.withSerial2 && l.serial2.trim() ? { serial2: l.serial2.trim() } : {}),
            ...(Object.keys(l.unitAttrs).length ? { attrs: l.unitAttrs } : {}),
          };
        }),
      };

      let res;
      try {
        res = await createPurchaseAction(payload);
      } catch {
        res = { ok: false as const, error: FAILED };
      }
      if (!res.ok) {
        const { line, text } = splitLineError(res.error);
        const target = line !== null ? resolved[line - 1] : undefined;
        if (target) setServerErrors({ [target.key]: text });
        else setFormError(text);
        return;
      }
      toast(`Alış kaydedildi: ${formatTL(res.total)}.`);
      router.push("/stok");
    });
  };

  const isLine = source === "line";
  const anyZero = lines.some((l) => l.cost.trim() !== "" && parseAmount(l.cost) === 0);

  return (
    <form
      className="al-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="stk-ws-3">
        {/* SOL: kaynak + müşteri / tedarikçi */}
        <section className="stk-pane stk-fill al-left" aria-labelledby="al-kaynak">
          <h2 id="al-kaynak">Cihaz nereden geldi?</h2>
          <div className="al-seg" role="group" aria-label="Alış kaynağı">
            <button type="button" aria-pressed={source === "line"} onClick={() => pickSource("line")}>
              <b>Müşteri hattından</b>
              <small>Verilen nakit maliyettir</small>
            </button>
            <button type="button" aria-pressed={source === "supplier"} onClick={() => pickSource("supplier")}>
              <b>Tedarikçiden</b>
              <small>Nakit ya da kartla</small>
            </button>
          </div>

          {source ? (
            <div className="al-who stk-scroll">
              <h2 id="al-kisi">{isLine ? "Müşteri" : "Tedarikçi"}</h2>
              {isLine ? (
                <SearchPick
                  label="Ringo müşterisi"
                  selected={customer ? { title: customer.full_name, sub: customer.phone } : null}
                  onClear={() => {
                    setCustomer(null);
                    setCustQ("");
                  }}
                  query={custQ}
                  onQuery={setCustQ}
                  items={custItems.map((c) => ({ id: c.id, title: c.full_name, sub: c.phone }))}
                  loading={custLoading}
                  placeholder="Ad ya da telefon yazın"
                  emptyText={custQ.trim().length < 2 ? "En az 2 karakter yazın." : "Müşteri bulunamadı."}
                  error={custError ?? (attempted ? headerProblems.customer : undefined)}
                  onPick={(id) => {
                    const c = custItems.find((x) => x.id === id);
                    if (c) {
                      setCustomer(c);
                      setCustError(undefined);
                    }
                  }}
                />
              ) : (
                <>
                  <SearchPick
                    label="Cari"
                    selected={party ? { title: party.name, sub: party.phone ?? undefined } : null}
                    onClear={() => {
                      setPartyId("");
                      setPartyQ("");
                    }}
                    query={partyQ}
                    onQuery={setPartyQ}
                    items={partyItems}
                    alwaysList
                    placeholder="Cari adı ya da telefon ara"
                    emptyText="Eşleşen cari yok."
                    error={attempted ? headerProblems.party : undefined}
                    onPick={(id) => {
                      setPartyId(id);
                      setPartyQ("");
                    }}
                    footer={
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        onClick={() => setQuick({ kind: "firm", name: partyQ.trim(), phone: "" })}
                      >
                        Yeni cari ekle
                      </button>
                    }
                  />
                  {quick && !party ? (
                    <div className="al-quick" role="group" aria-label="Yeni cari">
                      <Segmented
                        label="Cari türü"
                        value={quick.kind}
                        onChange={(kind) => setQuick({ ...quick, kind })}
                        options={[
                          { value: "firm", label: "Firma" },
                          { value: "person", label: "Kişi" },
                        ]}
                      />
                      <Input
                        label="Cari adı"
                        value={quick.name}
                        maxLength={120}
                        onChange={(e) => setQuick({ ...quick, name: e.target.value, error: undefined })}
                      />
                      <Input
                        label="Telefon (isteğe bağlı)"
                        inputMode="tel"
                        value={quick.phone}
                        onChange={(e) => setQuick({ ...quick, phone: e.target.value, error: undefined })}
                      />
                      {quick.error ? (
                        <div className="form-error" role="alert">
                          {quick.error}
                        </div>
                      ) : null}
                      <div className="al-row">
                        <Button variant="brand" size="sm" disabled={quickPending} onClick={addQuickParty}>
                          Cariyi ekle
                        </Button>
                        <Button variant="soft" size="sm" disabled={quickPending} onClick={() => setQuick(null)}>
                          Vazgeç
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </>
              )}
            </div>
          ) : (
            <p className="stk-empty">Önce cihazın nereden geldiğini seçin.</p>
          )}
        </section>

        {source ? (
          <>
            {/* ORTA: ürün satırları */}
            <section className="stk-pane stk-fill al-mid" aria-labelledby="al-satir">
              <h2 id="al-satir">{isLine ? "Cihazlar" : "Ürünler"}</h2>
              <div className="al-lines stk-scroll">
                {lines.map((l, i) => (
                  <LineCard
                    key={l.key}
                    line={l}
                    index={i}
                    ctx={ctx}
                    attempted={attempted}
                    serverError={serverErrors[l.key]}
                    canRemove={lines.length > 1}
                    onChange={(patch) => patchLine(l.key, patch)}
                    onRemove={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                  />
                ))}
              </div>
              <div>
                <Button variant="soft" onClick={() => setLines((ls) => [...ls, emptyLine(nextKey())])}>
                  {isLine ? "Cihaz ekle" : "Satır ekle"}
                </Button>
              </div>
            </section>

            {/* SAĞ: ödeme + özet + kaydet */}
            <section className="stk-pane stk-pane-sticky al-right" aria-labelledby="al-odeme">
              <h2 id="al-odeme">Ödeme</h2>
              <div className="al-pay">
                <Segmented
                  label="Ödeme şekli"
                  value={payment}
                  onChange={setPayment}
                  options={[
                    { value: "cash", label: "Nakit" },
                    { value: "card", label: "Kart" },
                  ]}
                />
                <label className="al-f al-date">
                  <span className="lbl">Tarih</span>
                  <input
                    className="input al-in"
                    type="date"
                    value={date}
                    max={today}
                    aria-invalid={attempted && headerProblems.date ? true : undefined}
                    onChange={(e) => setDate(e.target.value)}
                  />
                  {attempted && headerProblems.date ? <span className="err">{headerProblems.date}</span> : null}
                </label>
              </div>

              {isLine ? (
                <>
                  <div className="field">
                    <span className="lbl">Operatör (isteğe bağlı)</span>
                    <div className="al-ops" role="group" aria-label="Operatör">
                      {OPERATORS.map((o) => (
                        <button
                          key={o.code}
                          type="button"
                          className="al-op"
                          aria-pressed={operator === o.code}
                          onClick={() => setOperator(operator === o.code ? "" : o.code)}
                        >
                          <OperatorLogo operator={o.code} />
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="al-two">
                    <label className="al-f">
                      <span className="lbl">Taksit toplamı (TL, isteğe bağlı)</span>
                      <input
                        className="input al-in"
                        inputMode="decimal"
                        value={instTotal}
                        aria-invalid={attempted && headerProblems.instTotal ? true : undefined}
                        onChange={(e) => setInstTotal(e.target.value)}
                      />
                      {attempted && headerProblems.instTotal ? <span className="err">{headerProblems.instTotal}</span> : null}
                    </label>
                    <label className="al-f">
                      <span className="lbl">Taksit ayı (isteğe bağlı)</span>
                      <input
                        className="input al-in"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={60}
                        value={instMonths}
                        aria-invalid={attempted && headerProblems.instMonths ? true : undefined}
                        onChange={(e) => setInstMonths(e.target.value)}
                      />
                      {attempted && headerProblems.instMonths ? <span className="err">{headerProblems.instMonths}</span> : null}
                    </label>
                  </div>
                  <span className="al-hint">Taksit yalnız bilgi; kâra girmez.</span>
                </>
              ) : null}

              <label className="al-f">
                <span className="lbl">Not (isteğe bağlı)</span>
                <textarea
                  className="input al-in al-note"
                  rows={2}
                  maxLength={500}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>

              <div className="al-bar" data-testid="al-bar">
                <div className="al-bar-total">
                  <small>{deviceCount > 0 ? `${deviceCount} ürün` : "Toplam"}</small>
                  <b data-testid="al-total">{formatTL(total)}</b>
                </div>
                {anyZero ? <span className="al-warn al-bar-zero">Bir kalemde tutar 0 TL.</span> : null}
                {formError ? (
                  <div className="form-error al-bar-err" role="alert">
                    {formError}
                  </div>
                ) : null}
                <Button type="submit" variant="brand" disabled={pending}>
                  {pending ? "Kaydediliyor..." : "Alışı kaydet"}
                </Button>
              </div>
            </section>
          </>
        ) : null}
      </div>
    </form>
  );
}
