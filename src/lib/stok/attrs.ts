/** Kategori ek alanı (stock_category_fields) için saf yardımcılar; AttrFields bileşeni kullanır. */

export type FieldType = "text" | "number" | "select" | "date";
export type FieldLevel = "product" | "unit";

export type FieldDef = {
  id: string;
  /** Hangi kategoriye ait (listelerde kategoriye göre süzmek için). */
  category_id?: string;
  key: string;
  label: string;
  type: FieldType;
  options: string[];
  required: boolean;
  level: FieldLevel;
  sort: number;
  is_active: boolean;
};

export type AttrValues = Record<string, string | number>;

/** Verilen seviyedeki aktif alanlar, sıraya göre. */
export function fieldsFor(fields: FieldDef[], level: FieldLevel): FieldDef[] {
  return fields.filter((f) => f.level === level && f.is_active).sort((a, b) => a.sort - b.sort);
}

/** Zorunlu olup boş kalan alanların anahtar listesi. */
export function missingRequired(fields: FieldDef[], level: FieldLevel, values: AttrValues): string[] {
  return fieldsFor(fields, level)
    .filter((f) => f.required && (values[f.key] === undefined || String(values[f.key]).trim() === ""))
    .map((f) => f.key);
}

/** Alan değerini ayarlar; boş değer anahtarı siler (jsonb'de boş metin tutulmaz). Sayı alanı sayı olarak saklanır. */
export function setAttr(field: FieldDef, values: AttrValues, raw: string): AttrValues {
  const next = { ...values };
  const text = raw.trim();
  if (text === "") {
    delete next[field.key];
    return next;
  }
  if (field.type === "number") {
    const n = Number(text.replace(",", "."));
    if (Number.isFinite(n)) next[field.key] = n;
    return next;
  }
  next[field.key] = field.type === "text" ? raw : text;
  return next;
}

/** Sunucudan gelen jsonb'yi AttrValues'a indirger (yalnız metin ve sayı). */
export function toAttrValues(json: unknown): AttrValues {
  const out: AttrValues = {};
  if (json && typeof json === "object" && !Array.isArray(json)) {
    for (const [k, v] of Object.entries(json)) {
      if (typeof v === "string" || typeof v === "number") out[k] = v;
    }
  }
  return out;
}
