"use client";

/**
 * Kategori ek alanları için form girdileri (stok kartı, alış satırı, cihaz seviyesi).
 *
 * Kullanım:
 *   <AttrFields fields={kategoriAlanlari} level="product" value={attrs} onChange={setAttrs} errors={{ [anahtar]: "..." }} />
 *
 * - fields: o kategorinin tüm alan tanımları (stock_category_fields satırları, FieldDef); bileşen `level` ve
 *   aktifliğe göre kendisi süzer. Kategori değişince üst bileşen `value`'yu sıfırlamalı.
 * - value / onChange: jsonb nesnesi ({alan_anahtari: metin | sayı}); boş alan anahtarı siler. RPC'ye aynen verilir.
 * - Süzgeçten düşen (pasif / başka seviye) anahtarlara dokunulmaz, value'da olduğu gibi kalır.
 * - Zorunluluk denetimi için `missingRequired(fields, level, value)` (src/lib/stok/attrs.ts); asıl doğrulama DB'de.
 */
import { Input, Select } from "@/components/ui";
import { fieldsFor, setAttr, type AttrValues, type FieldDef, type FieldLevel } from "@/lib/stok/attrs";
import "./AttrFields.css";

export type AttrFieldsProps = {
  fields: FieldDef[];
  level: FieldLevel;
  value: AttrValues;
  onChange: (next: AttrValues) => void;
  errors?: Record<string, string>;
  disabled?: boolean;
  /** Aynı sayfada birden çok kümede id çakışmasın diye. */
  idPrefix?: string;
};

export function AttrFields({ fields, level, value, onChange, errors, disabled, idPrefix = "attr" }: AttrFieldsProps) {
  const list = fieldsFor(fields, level);
  if (list.length === 0) return null;
  return (
    <div className="attr-fields">
      {list.map((f) => {
        const id = `${idPrefix}-${f.key}`;
        const label = f.required ? f.label : `${f.label} (isteğe bağlı)`;
        const cur = value[f.key];
        const error = errors?.[f.key];
        if (f.type === "select") {
          return (
            <Select
              key={f.id}
              id={id}
              label={label}
              error={error}
              disabled={disabled}
              value={cur === undefined ? "" : String(cur)}
              onChange={(e) => onChange(setAttr(f, value, e.target.value))}
            >
              <option value="">Seçin</option>
              {f.options.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </Select>
          );
        }
        return (
          <Input
            key={f.id}
            id={id}
            label={label}
            error={error}
            disabled={disabled}
            type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"}
            inputMode={f.type === "number" ? "decimal" : undefined}
            step={f.type === "number" ? "any" : undefined}
            value={cur === undefined ? "" : String(cur)}
            onChange={(e) => onChange(setAttr(f, value, e.target.value))}
          />
        );
      })}
    </div>
  );
}
