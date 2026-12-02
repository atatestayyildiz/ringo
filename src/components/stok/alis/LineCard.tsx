"use client";

import { useMemo, useState } from "react";
import { AttrFields } from "@/components/stok/AttrFields";
import { Input, Select } from "@/components/ui";
import { fieldsFor, missingRequired, type AttrValues } from "@/lib/stok/attrs";
import { formatTL } from "@/lib/stok/format";
import { imeiWarning, serialWarning } from "@/lib/stok/imei";
import { SearchPick } from "./SearchPick";
import {
  fold,
  parseAmount,
  type AlisCategory,
  type AlisProduct,
  type FieldDef,
  type Source,
  type Tracking,
} from "./shared";

export type Line = {
  key: string;
  mode: "pick" | "new";
  productId: string;
  newCat: string;
  newBrand: string;
  newModel: string;
  newAttrs: AttrValues;
  serial: string;
  serial2: string;
  withSerial2: boolean;
  unitAttrs: AttrValues;
  qty: string;
  cost: string;
};

export function emptyLine(key: string): Line {
  return {
    key,
    mode: "pick",
    productId: "",
    newCat: "",
    newBrand: "",
    newModel: "",
    newAttrs: {},
    serial: "",
    serial2: "",
    withSerial2: false,
    unitAttrs: {},
    qty: "1",
    cost: "",
  };
}

export type LineCtx = {
  source: Source;
  categories: AlisCategory[];
  products: AlisProduct[];
  fields: FieldDef[];
};

/** Satırın kategorisi: seçili kartın ya da yeni kartın kategorisi. */
export function lineCategory(line: Line, ctx: LineCtx): AlisCategory | null {
  if (line.mode === "new") return ctx.categories.find((c) => c.id === line.newCat) ?? null;
  const p = ctx.products.find((x) => x.id === line.productId);
  return p ? (ctx.categories.find((c) => c.id === p.category_id) ?? null) : null;
}

export type LineCheck = { fields: Record<string, string>; unitAttr: Record<string, string>; newAttr: Record<string, string> };

/** Satırın istemci denetimi (asıl doğrulama DB'de). Boş nesneler = sorun yok. */
export function checkLine(line: Line, ctx: LineCtx): LineCheck {
  const fields: Record<string, string> = {};
  const unitAttr: Record<string, string> = {};
  const newAttr: Record<string, string> = {};
  const cat = lineCategory(line, ctx);
  const catFields = cat ? ctx.fields.filter((f) => f.category_id === cat.id) : [];

  if (line.mode === "new") {
    if (!line.newCat) fields.cat = "Kategori seçin.";
    if (!line.newBrand.trim()) fields.brand = "Marka boş olamaz.";
    if (!line.newModel.trim()) fields.model = "Model boş olamaz.";
    for (const k of missingRequired(catFields, "product", line.newAttrs)) newAttr[k] = "Bu alan zorunlu.";
  } else if (!line.productId) {
    fields.product = "Kart seçin.";
  }

  if (cat && cat.tracking !== "qty") {
    if (!line.serial.trim()) fields.serial = cat.tracking === "imei" ? "IMEI girin." : "Seri numarası girin.";
    if (line.withSerial2 && !line.serial2.trim()) fields.serial2 = "İkinci IMEI girin ya da kaldırın.";
    for (const k of missingRequired(catFields, "unit", line.unitAttrs)) unitAttr[k] = "Bu alan zorunlu.";
  }
  if (cat && cat.tracking === "qty") {
    const q = Number(line.qty);
    if (!Number.isInteger(q) || q < 1) fields.qty = "Adet 1 ya da daha fazla olmalı.";
  }
  if (parseAmount(line.cost) === null) fields.cost = "Tutarı girin (0 olabilir).";
  return { fields, unitAttr, newAttr };
}

export function lineOk(c: LineCheck): boolean {
  return (
    Object.keys(c.fields).length === 0 && Object.keys(c.unitAttr).length === 0 && Object.keys(c.newAttr).length === 0
  );
}

/** Satır toplamı (adetli: adet x birim fiyat). */
export function lineTotal(line: Line, ctx: LineCtx): number {
  const c = parseAmount(line.cost);
  if (c === null) return 0;
  const cat = lineCategory(line, ctx);
  if (cat?.tracking === "qty") {
    const q = Number(line.qty);
    return Number.isInteger(q) && q > 0 ? c * q : 0;
  }
  return c;
}

export function LineCard({
  line,
  index,
  ctx,
  onChange,
  onRemove,
  canRemove,
  attempted,
  serverError,
}: {
  line: Line;
  index: number;
  ctx: LineCtx;
  onChange: (patch: Partial<Line>) => void;
  onRemove: () => void;
  canRemove: boolean;
  attempted: boolean;
  serverError?: string;
}) {
  const [q, setQ] = useState("");
  const isLine = ctx.source === "line";
  const cat = lineCategory(line, ctx);
  const tracking: Tracking | null = cat?.tracking ?? null;
  const check = attempted ? checkLine(line, ctx) : { fields: {}, unitAttr: {}, newAttr: {} };
  const catFields = cat ? ctx.fields.filter((f) => f.category_id === cat.id) : [];

  // Hat alışında yalnız IMEI/seri takipli kategoriler; tedarikçide hepsi.
  const allowedCats = useMemo(
    () => (isLine ? ctx.categories.filter((c) => c.tracking !== "qty") : ctx.categories),
    [isLine, ctx.categories],
  );
  const allowedIds = useMemo(() => new Set(allowedCats.map((c) => c.id)), [allowedCats]);
  const catName = (id: string) => ctx.categories.find((c) => c.id === id)?.name ?? "";

  const results = useMemo(() => {
    const t = fold(q);
    return ctx.products
      .filter((p) => allowedIds.has(p.category_id) && (!t || fold(`${p.brand} ${p.model}`).includes(t)))
      .slice(0, 8)
      .map((p) => ({ id: p.id, title: `${p.brand} ${p.model}`, sub: catName(p.category_id) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, ctx.products, allowedIds]);

  const picked = ctx.products.find((p) => p.id === line.productId);
  const imeiWarn = tracking === "imei" ? imeiWarning(line.serial) : tracking === "serial" ? serialWarning(line.serial) : null;
  const imei2Warn = line.withSerial2 ? imeiWarning(line.serial2) : null;
  const costNum = parseAmount(line.cost);
  const zero = costNum === 0;
  const total = lineTotal(line, ctx);
  const no = index + 1;

  const serialLabel = tracking === "imei" ? "IMEI" : "Seri numarası";
  const hasUnitAttrs = !!cat && tracking !== "qty" && fieldsFor(catFields, "unit").length > 0;
  const costLabel = isLine ? "Verilen nakit (TL)" : "Birim fiyat (TL)";

  const delBtn = canRemove ? (
    <button type="button" className="al-del" onClick={onRemove} aria-label={`Satır ${no} sil`} title="Satırı sil">
      ×
    </button>
  ) : (
    <span className="al-del-ph" />
  );

  return (
    <fieldset className="al-line" aria-label={`Satır ${no}`} data-testid="al-line">
      {line.mode === "pick" ? (
        <div className="al-row1">
          <div className="al-c-card">
            <SearchPick
              label="Stok kartı"
              selected={picked ? { title: `${picked.brand} ${picked.model}`, sub: catName(picked.category_id) } : null}
              onClear={() => onChange({ productId: "", serial: "", serial2: "", withSerial2: false, unitAttrs: {} })}
              query={q}
              onQuery={setQ}
              items={results}
              alwaysList
              placeholder="Marka ya da model ara"
              emptyText="Eşleşen kart yok."
              error={check.fields.product}
              onPick={(id) => {
                setQ("");
                onChange({ productId: id, serial: "", serial2: "", withSerial2: false, unitAttrs: {} });
              }}
              footer={
                <button
                  type="button"
                  className="btn btn-soft btn-sm"
                  onClick={() => onChange({ mode: "new", productId: "", newCat: allowedCats[0]?.id ?? "" })}
                >
                  Yeni kart
                </button>
              }
            />
          </div>
          <div className="al-c-serial">
            {cat && tracking !== "qty" ? (
              <label className="al-f">
                <span className="lbl">{serialLabel}</span>
                <input
                  className="input al-in"
                  value={line.serial}
                  inputMode={tracking === "imei" ? "numeric" : undefined}
                  autoComplete="off"
                  maxLength={40}
                  aria-invalid={check.fields.serial ? true : undefined}
                  onChange={(e) => onChange({ serial: e.target.value })}
                />
                {check.fields.serial ? <span className="err">{check.fields.serial}</span> : null}
              </label>
            ) : null}
            {cat && tracking === "qty" ? (
              <label className="al-f">
                <span className="lbl">Adet</span>
                <input
                  className="input al-in"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  step={1}
                  value={line.qty}
                  aria-invalid={check.fields.qty ? true : undefined}
                  onChange={(e) => onChange({ qty: e.target.value })}
                />
                {check.fields.qty ? <span className="err">{check.fields.qty}</span> : null}
              </label>
            ) : null}
          </div>
          <div className="al-c-cost">
            <label className="al-f">
              <span className="lbl">{costLabel}</span>
              <input
                className="input al-in"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0"
                value={line.cost}
                aria-invalid={check.fields.cost ? true : undefined}
                onChange={(e) => onChange({ cost: e.target.value })}
              />
              {check.fields.cost ? <span className="err">{check.fields.cost}</span> : null}
            </label>
          </div>
          {delBtn}
        </div>
      ) : (
        <div className="al-newcard">
          <div className="al-newcard-head">
            <b>Yeni stok kartı</b>
            <span className="al-newcard-actions">
              <button type="button" className="al-remove" onClick={() => onChange({ mode: "pick" })}>
                Kayıtlı karttan seç
              </button>
              {canRemove ? delBtn : null}
            </span>
          </div>
          <div className="al-newgrid">
            <Select
              label="Kategori"
              value={line.newCat}
              error={check.fields.cat}
              onChange={(e) =>
                onChange({ newCat: e.target.value, newAttrs: {}, unitAttrs: {}, serial: "", serial2: "", withSerial2: false })
              }
            >
              {allowedCats.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
            <Input
              label="Marka"
              value={line.newBrand}
              maxLength={60}
              error={check.fields.brand}
              onChange={(e) => onChange({ newBrand: e.target.value })}
            />
            <Input
              label="Model"
              value={line.newModel}
              maxLength={100}
              error={check.fields.model}
              onChange={(e) => onChange({ newModel: e.target.value })}
            />
          </div>
          <AttrFields
            fields={catFields}
            level="product"
            idPrefix={`k${line.key}`}
            value={line.newAttrs}
            errors={check.newAttr}
            onChange={(newAttrs) => onChange({ newAttrs })}
          />
          <div className="al-newgrid">
            {cat && tracking !== "qty" ? (
              <Input
                label={serialLabel}
                value={line.serial}
                inputMode={tracking === "imei" ? "numeric" : undefined}
                autoComplete="off"
                maxLength={40}
                error={check.fields.serial}
                onChange={(e) => onChange({ serial: e.target.value })}
              />
            ) : null}
            {cat && tracking === "qty" ? (
              <Input
                label="Adet"
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                value={line.qty}
                error={check.fields.qty}
                onChange={(e) => onChange({ qty: e.target.value })}
              />
            ) : null}
            <Input
              label={costLabel}
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              value={line.cost}
              error={check.fields.cost}
              onChange={(e) => onChange({ cost: e.target.value })}
            />
          </div>
        </div>
      )}

      {imeiWarn && line.serial.trim() ? (
        <span className="al-warn" role="status">
          {imeiWarn}
        </span>
      ) : null}

      {cat && tracking === "imei" ? (
        line.withSerial2 ? (
          <div className="al-row2">
            <label className="al-f al-f-inline">
              <span className="lbl">İkinci IMEI</span>
              <input
                className="input al-in"
                value={line.serial2}
                inputMode="numeric"
                autoComplete="off"
                maxLength={40}
                aria-invalid={check.fields.serial2 ? true : undefined}
                onChange={(e) => onChange({ serial2: e.target.value })}
              />
            </label>
            <button type="button" className="al-remove" onClick={() => onChange({ withSerial2: false, serial2: "" })}>
              {"İkinci IMEI'yi kaldır"}
            </button>
            {check.fields.serial2 ? <span className="al-err">{check.fields.serial2}</span> : null}
            {imei2Warn && line.serial2.trim() ? (
              <span className="al-warn" role="status">
                {imei2Warn}
              </span>
            ) : null}
          </div>
        ) : (
          <div className="al-row2">
            <button type="button" className="al-chip" onClick={() => onChange({ withSerial2: true })}>
              + İkinci IMEI ekle
            </button>
          </div>
        )
      ) : null}

      {hasUnitAttrs ? (
        <AttrFields
          fields={catFields}
          level="unit"
          idPrefix={`u${line.key}`}
          value={line.unitAttrs}
          errors={check.unitAttr}
          onChange={(unitAttrs) => onChange({ unitAttrs })}
        />
      ) : null}

      {zero ? (
        <span className="al-warn" role="status">
          Tutar 0 TL. Takas ya da hediye ise sorun yok, yine de kaydedilir.
        </span>
      ) : null}
      {tracking === "qty" && total > 0 ? <span className="al-sub">Satır toplamı: {formatTL(total)}</span> : null}

      {serverError ? (
        <div className="form-error" role="alert">
          {serverError}
        </div>
      ) : null}
    </fieldset>
  );
}
