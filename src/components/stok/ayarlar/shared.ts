/** Stok ayarları ekranının ortak tipleri ve etiketleri (saf). */

export type CategoryRow = {
  id: string;
  name: string;
  tracking: "imei" | "serial" | "qty";
  sort: number;
  is_active: boolean;
};

export type FieldRow = {
  id: string;
  category_id: string;
  label: string;
  type: "text" | "number" | "select" | "date";
  level: "product" | "unit";
  options: string[];
  required: boolean;
  sort: number;
  is_active: boolean;
};

export const TRACKING_LABEL: Record<CategoryRow["tracking"], string> = {
  imei: "IMEI",
  serial: "Seri no",
  qty: "Adet",
};

export const TRACKING_HINT: Record<CategoryRow["tracking"], string> = {
  imei: "Her cihaz 15 haneli IMEI ile tek tek takip edilir.",
  serial: "Her cihaz seri numarasıyla tek tek takip edilir (ör. saat).",
  qty: "Seri numarası yok, yalnız adet tutulur (ör. aksesuar).",
};

export const FIELD_TYPE_LABEL: Record<FieldRow["type"], string> = {
  text: "Metin",
  number: "Sayı",
  select: "Seçim",
  date: "Tarih",
};

export const FIELD_LEVEL_LABEL: Record<FieldRow["level"], string> = {
  product: "Model kartında",
  unit: "Her cihazda",
};

/** Seçenek metnini (satır başına bir seçenek ya da virgül) temiz listeye çevirir; tekrarlar atılır. */
export function parseOptions(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of text.split(/[\n,]/)) {
    const v = part.trim();
    const k = v.toLocaleLowerCase("tr");
    if (v && !seen.has(k)) {
      seen.add(k);
      out.push(v);
    }
  }
  return out;
}
