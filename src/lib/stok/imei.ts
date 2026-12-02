/** IMEI / seri yardımcıları (form uyarısı için). Asıl doğrulama DB'de (_stock_code, _stock_imei_valid). Saf; testli. */

/** DB'nin saklama biçimi: boşluk atılır, büyük harf; yalnız rakam ve tire ise tireler de atılır. */
export function normalizeSerial(raw: string | null | undefined): string {
  const v = String(raw ?? "").replace(/\s+/g, "").toUpperCase();
  return /^[0-9-]+$/.test(v) ? v.replace(/-/g, "") : v;
}

/** Luhn sağlaması (yalnız rakamlardan oluşan metin). */
export function luhnValid(digits: string): boolean {
  if (!/^\d+$/.test(digits)) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

/** 15 hane + Luhn. */
export function isValidImei(raw: string | null | undefined): boolean {
  const v = normalizeSerial(raw);
  return /^\d{15}$/.test(v) && luhnValid(v);
}

/** Form uyarısı: geçerliyse ya da boşsa null. */
export function imeiWarning(raw: string | null | undefined): string | null {
  const v = normalizeSerial(raw);
  if (!v) return null;
  if (!/^\d+$/.test(v)) return "IMEI yalnız rakamlardan oluşur.";
  if (v.length !== 15) return `IMEI 15 haneli olmalı (${v.length} hane girildi).`;
  if (!luhnValid(v)) return "IMEI sağlaması tutmuyor, rakamları kontrol edin.";
  return null;
}

/** Seri numarası (imei olmayan takip): 3-40 karakter. */
export function serialWarning(raw: string | null | undefined): string | null {
  const v = normalizeSerial(raw);
  if (!v) return null;
  if (v.length < 3 || v.length > 40) return "Seri numarası 3-40 karakter olmalı.";
  return null;
}
