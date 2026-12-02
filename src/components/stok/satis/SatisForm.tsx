"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  createSaleAction,
  findCustomersAction,
  findStockAction,
  quickPartyAction,
} from "@/app/(app)/stok/satis/actions";
import { Button, Card, Input, Modal, Segmented, Select, Textarea, useToast } from "@/components/ui";
import { formatTL, formatTLSigned } from "@/lib/stok/format";
import {
  itemToLine,
  lineKey,
  lineQty,
  normCode,
  parseMoney,
  totalsOf,
  type CategoryOpt,
  type CustomerOpt,
  type FoundProduct,
  type FoundUnit,
  type Line,
  type PartyOpt,
  type StockItem,
} from "./shared";

type Buyer = "party" | "customer" | "retail";
type Pay = "" | "cash" | "card" | "transfer";

const PHONE_RE = /^05\d{9}$/;

function todayIst(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
  }).format(new Date());
}

type Props = {
  stock: StockItem[];
  categories: CategoryOpt[];
  parties: PartyOpt[];
  initial: StockItem | null;
  initialMissing: boolean;
};

/** /stok/satis: ürün satırları, alıcı, ödeme, canlı toplam ve kâr. İş kuralı DB'de (stock_create_sale). */
export function SatisForm({ stock, categories, parties: initialParties, initial, initialMissing }: Props) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();

  const [lines, setLines] = useState<Line[]>(() => (initial ? [itemToLine(initial)] : []));
  const [error, setError] = useState<string | undefined>(
    initialMissing ? "Bu cihaz stokta değil, satılmış ya da bulunamadı." : undefined,
  );

  // ---- ürün ekleme (IMEI/seri yazarak)
  const [code, setCode] = useState("");
  const [found, setFound] = useState<{
    units: FoundUnit[];
    products: FoundProduct[];
  } | null>(null);
  const [codeMsg, setCodeMsg] = useState<string | undefined>();
  const seq = useRef(0);
  const linesRef = useRef(lines);
  useEffect(() => {
    linesRef.current = lines;
  }, [lines]);

  const hasLine = (k: string) => linesRef.current.some((l) => l.key === k);

  function addLine(l: Line): boolean {
    if (hasLine(l.key)) {
      setCodeMsg("Bu ürün zaten satırlarda. Aynı cihaz ya da ürün iki satıra eklenemez.");
      return false;
    }
    setLines((cur) => [...cur, l]);
    setCodeMsg(undefined);
    return true;
  }

  function addFoundUnit(u: FoundUnit) {
    if (
      addLine({
        key: lineKey({
          kind: "unit",
          unit_id: u.unit_id,
          product_id: u.product_id,
        }),
        kind: "unit",
        unit_id: u.unit_id,
        product_id: u.product_id,
        title: `${u.brand} ${u.model}`.trim(),
        serial: u.serial,
        cost: Number(u.cost) || 0,
        maxQty: 1,
        qty: "1",
        price: "",
      })
    ) {
      setCode("");
      setFound(null);
    }
  }

  function addFoundProduct(p: FoundProduct) {
    if (
      addLine({
        key: lineKey({ kind: "qty", unit_id: null, product_id: p.product_id }),
        kind: "qty",
        unit_id: null,
        product_id: p.product_id,
        title: `${p.brand} ${p.model}`.trim(),
        serial: null,
        cost: Number(p.avg_cost) || 0,
        maxQty: Number(p.qty_on_hand) || 0,
        qty: "1",
        price: "",
      })
    ) {
      setCode("");
      setFound(null);
    }
  }

  useEffect(() => {
    const q = code.trim();
    if (q.length < 2) return;
    const mine = ++seq.current;
    const t = setTimeout(async () => {
      const r = await findStockAction(q);
      if (mine !== seq.current) return;
      if (!r.ok) {
        setCodeMsg(r.error);
        return;
      }
      const norm = normCode(q);
      const exact = r.units.filter((u) => normCode(u.serial) === norm || (u.serial2 && normCode(u.serial2) === norm));
      const inStock = r.units.filter((u) => u.status === "in_stock");
      if (exact.length === 1 && exact[0].status === "in_stock") {
        const u = exact[0];
        const key = lineKey({
          kind: "unit",
          unit_id: u.unit_id,
          product_id: u.product_id,
        });
        if (linesRef.current.some((l) => l.key === key)) {
          setFound(null);
          setCodeMsg("Bu cihaz zaten satırlarda.");
          return;
        }
        addFoundUnit(u);
        return;
      }
      if (exact.length === 1) {
        setFound(null);
        setCodeMsg("Bu cihaz stokta değil (satılmış ya da stoktan çıkmış).");
        return;
      }
      setFound({ units: inStock, products: r.products });
      setCodeMsg(inStock.length + r.products.length === 0 ? "Stokta böyle bir cihaz ya da ürün yok." : undefined);
    }, 250);
    return () => clearTimeout(t);
    // addFoundUnit yalnız setState ve ref kullanır; bağımlılığa gerek yok
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  // ---- stoktan seç
  const [pickOpen, setPickOpen] = useState(false);
  const [pickCat, setPickCat] = useState("");
  const [pickQ, setPickQ] = useState("");
  const pickList = useMemo(() => {
    const q = pickQ.trim().toLocaleLowerCase("tr-TR");
    return stock.filter((it) => {
      if (pickCat && it.category_id !== pickCat) return false;
      if (!q) return true;
      return `${it.brand} ${it.model} ${it.serial ?? ""} ${it.category}`.toLocaleLowerCase("tr-TR").includes(q);
    });
  }, [stock, pickCat, pickQ]);
  const stockCats = useMemo(() => {
    const ids = new Set(stock.map((s) => s.category_id));
    return categories.filter((c) => ids.has(c.id));
  }, [stock, categories]);

  // ---- alıcı
  const [buyer, setBuyer] = useState<Buyer>("retail");
  const [parties, setParties] = useState<PartyOpt[]>(initialParties);
  const [partyId, setPartyId] = useState("");
  const [partyQ, setPartyQ] = useState("");
  const [newParty, setNewParty] = useState<{
    kind: "firm" | "person";
    name: string;
    phone: string;
  } | null>(null);
  const [newPartyErr, setNewPartyErr] = useState<string | undefined>();
  const [custQ, setCustQ] = useState("");
  const [custList, setCustList] = useState<CustomerOpt[]>([]);
  const [custMsg, setCustMsg] = useState<string | undefined>();
  const [cust, setCust] = useState<CustomerOpt | null>(null);
  const [retailName, setRetailName] = useState("");
  const [retailPhone, setRetailPhone] = useState("");
  const custSeq = useRef(0);

  useEffect(() => {
    const q = custQ.trim();
    if (buyer !== "customer" || q.length < 2) return;
    const mine = ++custSeq.current;
    const t = setTimeout(async () => {
      const r = await findCustomersAction(q);
      if (mine !== custSeq.current) return;
      if (!r.ok) {
        setCustMsg(r.error);
        return;
      }
      setCustList(r.customers);
      setCustMsg(r.customers.length === 0 ? "Eşleşen müşteri yok." : undefined);
    }, 250);
    return () => clearTimeout(t);
  }, [custQ, buyer]);

  const partyShown = useMemo(() => {
    const q = partyQ.trim().toLocaleLowerCase("tr-TR");
    const digits = q.replace(/\D/g, "");
    return parties.filter(
      (p) =>
        !q || p.name.toLocaleLowerCase("tr-TR").includes(q) || (digits.length >= 3 && (p.phone ?? "").includes(digits)),
    );
  }, [parties, partyQ]);

  function saveNewParty() {
    if (!newParty) return;
    setNewPartyErr(undefined);
    start(async () => {
      const r = await quickPartyAction(newParty);
      if (!r.ok) {
        setNewPartyErr(r.error);
        return;
      }
      setParties((cur) => [...cur, r.party].sort((a, b) => a.name.localeCompare(b.name, "tr")));
      setPartyId(r.party.id);
      setNewParty(null);
      toast("Cari eklendi.");
    });
  }

  // ---- ödeme, tarih, not
  const [pay, setPay] = useState<Pay>("");
  const [day, setDay] = useState(todayIst);
  const [note, setNote] = useState("");

  const sums = totalsOf(lines);

  function patch(key: string, p: Partial<Line>) {
    setLines((cur) => cur.map((l) => (l.key === key ? { ...l, ...p } : l)));
  }

  function lineProblem(l: Line): string | undefined {
    const price = parseMoney(l.price);
    if (!Number.isFinite(price) || price <= 0) return "Birim fiyatı girin (0'dan büyük).";
    if (l.kind === "qty") {
      const q = lineQty(l);
      if (!Number.isFinite(q) || q < 1) return "Adet en az 1 olmalı.";
      if (q > l.maxQty) return `Stokta yalnız ${l.maxQty} adet var.`;
    }
    return undefined;
  }

  function submit() {
    setError(undefined);
    if (lines.length === 0) return setError("En az bir ürün ekleyin.");
    for (const l of lines) {
      const p = lineProblem(l);
      if (p) return setError(`${l.title}: ${p}`);
    }
    if (buyer === "party" && !partyId) return setError("Cari seçin.");
    if (buyer === "customer" && !cust) return setError("Ringo müşterisini seçin.");
    if (buyer === "retail") {
      if (!retailName.trim()) return setError("Perakende alıcının adını yazın.");
      if (retailPhone.trim() && !PHONE_RE.test(retailPhone.trim())) {
        return setError("Telefonu 05XXXXXXXXX biçiminde yazın ya da boş bırakın.");
      }
    }
    if (!pay) return setError("Ödeme şeklini seçin.");
    if (!day) return setError("Satış tarihini seçin.");

    start(async () => {
      const r = await createSaleAction({
        buyer_kind: buyer,
        party_id: buyer === "party" ? partyId : undefined,
        customer_id: buyer === "customer" ? cust?.id : undefined,
        retail_name: buyer === "retail" ? retailName : undefined,
        retail_phone: buyer === "retail" ? retailPhone : undefined,
        payment_method: pay,
        sold_on: day,
        note,
        lines: lines.map((l) =>
          l.kind === "unit"
            ? {
                unit_id: l.unit_id ?? undefined,
                unit_price: parseMoney(l.price),
              }
            : {
                product_id: l.product_id,
                qty: lineQty(l),
                unit_price: parseMoney(l.price),
              },
        ),
      });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      toast(`Satış kaydedildi: ${formatTL(r.total)}, kâr ${formatTLSigned(r.profit)}.`);
      router.push("/stok");
      router.refresh();
    });
  }

  return (
    <>
      <form
        className="ss-form"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Card className="ss-card">
          <h2 className="ss-h">Ürünler</h2>
          <div className="ss-add">
            <Input
              label="IMEI ya da seri no"
              value={code}
              inputMode="search"
              autoComplete="off"
              placeholder="IMEI, seri no ya da ürün adı"
              onChange={(e) => {
                setCode(e.target.value);
                if (e.target.value.trim().length < 2) {
                  seq.current++;
                  setFound(null);
                  setCodeMsg(undefined);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
            />
            <Button variant="soft" onClick={() => setPickOpen(true)}>
              Stoktan seç
            </Button>
          </div>
          {codeMsg ? (
            <p className="ss-msg" role="status">
              {codeMsg}
            </p>
          ) : null}
          {found && found.units.length + found.products.length > 0 ? (
            <ul className="ss-suggest" aria-label="Öneriler">
              {found.units.map((u) => (
                <li key={u.unit_id}>
                  <button type="button" className="ss-sug" onClick={() => addFoundUnit(u)}>
                    <b>
                      {u.brand} {u.model}
                    </b>
                    <small>
                      {u.serial} · {u.category} · Maliyet {formatTL(u.cost)}
                    </small>
                  </button>
                </li>
              ))}
              {found.products.map((p) => (
                <li key={p.product_id}>
                  <button type="button" className="ss-sug" onClick={() => addFoundProduct(p)}>
                    <b>
                      {p.brand} {p.model}
                    </b>
                    <small>
                      {p.category} · Stokta {p.qty_on_hand} adet · Maliyet {formatTL(p.avg_cost)}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          {lines.length === 0 ? (
            <p className="ss-empty">Henüz ürün eklenmedi.</p>
          ) : (
            <ul className="ss-lines" aria-label="Satış satırları">
              {lines.map((l) => {
                const price = parseMoney(l.price);
                const q = lineQty(l);
                const loss = Number.isFinite(price) && Number.isFinite(q) && price > 0 && price < l.cost;
                const profit = Number.isFinite(price) && Number.isFinite(q) ? (price - l.cost) * q : null;
                return (
                  <li key={l.key} className="ss-line">
                    <div className="ss-line-top">
                      <div className="ss-line-name">
                        <b>{l.title}</b>
                        {l.serial ? (
                          <small className="ss-mono">{l.serial}</small>
                        ) : (
                          <small>Adetli ürün, stokta {l.maxQty}</small>
                        )}
                      </div>
                      <button
                        type="button"
                        className="ss-x"
                        aria-label={`${l.title} satırını kaldır`}
                        onClick={() => setLines((cur) => cur.filter((x) => x.key !== l.key))}
                      >
                        Kaldır
                      </button>
                    </div>
                    <div className="ss-line-fields">
                      <Input
                        label="Birim fiyat (TL)"
                        inputMode="decimal"
                        value={l.price}
                        autoComplete="off"
                        onChange={(e) => patch(l.key, { price: e.target.value })}
                      />
                      {l.kind === "qty" ? (
                        <Input
                          label="Adet"
                          inputMode="numeric"
                          value={l.qty}
                          autoComplete="off"
                          onChange={(e) => patch(l.key, { qty: e.target.value })}
                        />
                      ) : null}
                    </div>
                    <p className="ss-sub">
                      Maliyet {formatTL(l.cost)}
                      {profit !== null ? `, kâr ${formatTLSigned(profit)}` : ""}
                    </p>
                    {loss ? (
                      <p className="ss-warn" role="status">
                        Zararına satış: fiyat maliyetin altında.
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card className="ss-card">
          <h2 className="ss-h">Alıcı</h2>
          <Segmented<Buyer>
            label="Alıcı türü"
            value={buyer}
            onChange={setBuyer}
            options={[
              { value: "party", label: "Cari" },
              { value: "customer", label: "Ringo müşterisi" },
              { value: "retail", label: "Perakende" },
            ]}
          />
          <div className="ss-buyer">
            {buyer === "party" ? (
              <>
                <div className="ss-add">
                  <Input
                    label="Cari ara"
                    value={partyQ}
                    autoComplete="off"
                    onChange={(e) => setPartyQ(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.preventDefault();
                    }}
                  />
                  <Button
                    variant="soft"
                    onClick={() => {
                      setNewPartyErr(undefined);
                      setNewParty({ kind: "firm", name: "", phone: "" });
                    }}
                  >
                    Yeni cari
                  </Button>
                </div>
                {parties.length === 0 ? (
                  <p className="ss-empty">Henüz cari yok. &quot;Yeni cari&quot; ile ekleyin.</p>
                ) : (
                  <ul className="ss-pick" aria-label="Cariler">
                    {partyShown.slice(0, 40).map((p) => (
                      <li key={p.id}>
                        <button
                          type="button"
                          className="ss-opt"
                          aria-pressed={partyId === p.id}
                          onClick={() => setPartyId(p.id)}
                        >
                          <b>{p.name}</b>
                          <small>{p.phone ?? (p.kind === "firm" ? "Firma" : "Kişi")}</small>
                        </button>
                      </li>
                    ))}
                    {partyShown.length === 0 ? <li className="ss-empty">Eşleşen cari yok.</li> : null}
                  </ul>
                )}
              </>
            ) : null}

            {buyer === "customer" ? (
              <>
                {cust ? (
                  <div className="ss-chosen">
                    <div>
                      <b>{cust.full_name}</b>
                      <small>{cust.phone ?? ""}</small>
                    </div>
                    <Button variant="soft" size="sm" onClick={() => setCust(null)}>
                      Değiştir
                    </Button>
                  </div>
                ) : (
                  <>
                    <Input
                      label="Müşteri ara (ad ya da telefon)"
                      value={custQ}
                      autoComplete="off"
                      onChange={(e) => {
                        setCustQ(e.target.value);
                        if (e.target.value.trim().length < 2) {
                          custSeq.current++;
                          setCustList([]);
                          setCustMsg(undefined);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") e.preventDefault();
                      }}
                    />
                    {custMsg ? <p className="ss-msg">{custMsg}</p> : null}
                    {custList.length > 0 ? (
                      <ul className="ss-pick" aria-label="Müşteriler">
                        {custList.map((c) => (
                          <li key={c.id}>
                            <button type="button" className="ss-opt" onClick={() => setCust(c)}>
                              <b>{c.full_name}</b>
                              <small>{c.phone ?? ""}</small>
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </>
                )}
                <p className="ss-sub">Müşterinin aşaması ve arama durumu değişmez.</p>
              </>
            ) : null}

            {buyer === "retail" ? (
              <div className="ss-grid2">
                <Input
                  label="Ad soyad"
                  value={retailName}
                  maxLength={80}
                  autoComplete="off"
                  onChange={(e) => setRetailName(e.target.value)}
                />
                <Input
                  label="Telefon (isteğe bağlı)"
                  type="tel"
                  inputMode="tel"
                  placeholder="05XXXXXXXXX"
                  value={retailPhone}
                  maxLength={11}
                  autoComplete="off"
                  onChange={(e) => setRetailPhone(e.target.value.replace(/\D/g, ""))}
                />
                <p className="ss-sub ss-span">Perakende alıcı Ringo müşteri listesine eklenmez.</p>
              </div>
            ) : null}
          </div>
        </Card>

        <Card className="ss-card">
          <h2 className="ss-h">Ödeme</h2>
          <Segmented<Pay>
            label="Ödeme şekli"
            value={pay}
            onChange={setPay}
            options={[
              { value: "cash", label: "Nakit" },
              { value: "card", label: "Kart" },
              { value: "transfer", label: "Havale" },
            ]}
          />
          <div className="ss-grid2">
            <Input label="Tarih" type="date" value={day} max={todayIst()} onChange={(e) => setDay(e.target.value)} />
          </div>
          <Textarea label="Not" rows={2} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
        </Card>

        <div className="ss-bar">
          <div className="ss-sum" aria-live="polite">
            <span>
              Toplam <b data-testid="sale-total">{formatTL(sums.total)}</b>
            </span>
            <span className={sums.profit < 0 ? "ss-neg" : undefined}>
              Kâr <b data-testid="sale-profit">{formatTLSigned(sums.profit)}</b>
            </span>
          </div>
          {error ? (
            <div className="form-error" role="alert">
              {error}
            </div>
          ) : null}
          <div className="ss-actions">
            <Button variant="soft" onClick={() => router.push("/stok")} disabled={pending}>
              Vazgeç
            </Button>
            <Button type="submit" variant="brand" disabled={pending}>
              {pending ? "Kaydediliyor" : "Satışı kaydet"}
            </Button>
          </div>
        </div>
      </form>

      <Modal open={pickOpen} onClose={() => setPickOpen(false)} title="Stoktan seç">
        <div className="ss-picker">
          <Input
            label="Ara"
            value={pickQ}
            autoComplete="off"
            data-autofocus=""
            onChange={(e) => setPickQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
          />
          <Select label="Kategori" value={pickCat} onChange={(e) => setPickCat(e.target.value)}>
            <option value="">Tümü</option>
            {stockCats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          {pickList.length === 0 ? (
            <p className="ss-empty">Stokta eşleşen ürün yok.</p>
          ) : (
            <ul className="ss-pick ss-pick-tall" aria-label="Stoktaki ürünler">
              {pickList.slice(0, 100).map((it) => {
                const k = lineKey(it);
                const added = lines.some((l) => l.key === k);
                return (
                  <li key={k}>
                    <button type="button" className="ss-opt" disabled={added} onClick={() => addLine(itemToLine(it))}>
                      <b>
                        {it.brand} {it.model}
                      </b>
                      <small>
                        {it.kind === "unit" ? it.serial : `${it.qty} adet`} · {it.category}
                        {added ? " · Eklendi" : ""}
                      </small>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="modal-foot">
            <Button variant="brand" onClick={() => setPickOpen(false)}>
              Tamam
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={newParty !== null} onClose={() => (pending ? undefined : setNewParty(null))} title="Yeni cari">
        {newParty ? (
          <div className="ss-picker">
            <Input
              label="Ad"
              value={newParty.name}
              maxLength={80}
              data-autofocus=""
              onChange={(e) => setNewParty({ ...newParty, name: e.target.value })}
            />
            <Select
              label="Tür"
              value={newParty.kind}
              onChange={(e) =>
                setNewParty({
                  ...newParty,
                  kind: e.target.value as "firm" | "person",
                })
              }
            >
              <option value="firm">Firma</option>
              <option value="person">Kişi</option>
            </Select>
            <Input
              label="Telefon (isteğe bağlı)"
              type="tel"
              inputMode="tel"
              value={newParty.phone}
              maxLength={20}
              onChange={(e) => setNewParty({ ...newParty, phone: e.target.value })}
            />
            {newPartyErr ? (
              <div className="form-error" role="alert">
                {newPartyErr}
              </div>
            ) : null}
            <div className="modal-foot">
              <Button variant="soft" onClick={() => setNewParty(null)} disabled={pending}>
                Vazgeç
              </Button>
              <Button variant="brand" onClick={saveNewParty} disabled={pending}>
                Kaydet
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </>
  );
}
