/**
 * Müşteriye geçiş (ekle + randevu, bağla) için saf mantık: telefon önerisi, form doğrulama, hata eşleme, arama süzgeci.
 * Tarayıcıya ve sunucuya bağımlı değildir; testi customer.test.ts.
 */
import { normalizeTrPhone } from "@/lib/import/phone";
import { toUserMessage, type ErrorLike } from "@/lib/errors";

/** Müşteri kartını kimlikle açan adres (Müşteriler sayfası ?m= parametresini okur). */
export function customerHref(id: string): string {
  return `/musteriler?m=${encodeURIComponent(id)}`;
}

/** +90 / 90 / 0 önekli ya da öneksiz, boşluk-nokta-tire ayraçlı Türk cep telefonu adayı. */
const PHONE_RE = /(?<![\d])(?:\+?90|0)?[\s.\-()]*5\d{2}[\s.\-()]*\d{3}[\s.\-()]*\d{2}[\s.\-()]*\d{2}(?![\d])/g;

/** Metindeki ilk geçerli cep telefonu (05XXXXXXXXX biçiminde) ya da null. */
export function findPhone(text: string | null | undefined): string | null {
  if (!text) return null;
  for (const m of text.matchAll(PHONE_RE)) {
    const n = normalizeTrPhone(m[0]);
    if (n) return n;
  }
  return null;
}

/**
 * Konuşmadaki telefon önerisi: yalnız gelen mesajlar, en yeniden eskiye; ilk bulunan döner.
 * `messages` zaman sırasındadır (eskiden yeniye).
 */
export function suggestPhone(messages: { direction: "in" | "out"; body: string | null }[]): string | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.direction !== "in") continue;
    const p = findPhone(m.body);
    if (p) return p;
  }
  return null;
}

export type AddForm = { fullName: string; phone: string };

/** Pencere içi hızlı doğrulama; sunucu/DB yine de kontrol eder. Hata yoksa null. */
export function validateAddForm(f: AddForm): string | null {
  if (!f.fullName.trim()) return "Ad boş olamaz.";
  if (!f.phone.trim()) return "Telefon numarası zorunlu.";
  if (!normalizeTrPhone(f.phone)) return "Geçerli bir cep telefonu yazın (05XX XXX XX XX).";
  return null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AddCustomerError = {
  message: string;
  /** Telefon kayıtlıysa mevcut müşterinin kimliği. */
  existingCustomerId?: string;
};

/** messenger_add_customer hatası -> kullanıcı metni (+ telefon çakışmasında mevcut müşteri). */
export function mapAddCustomerError(
  e: (ErrorLike & { hint?: string | null; details?: string | null }) | null | undefined,
): AddCustomerError {
  if (e?.code === "23505" && e.hint === "messenger_customer_exists") {
    const id = e.details && UUID.test(e.details.trim()) ? e.details.trim() : undefined;
    return { message: "Bu telefon zaten kayıtlı.", existingCustomerId: id };
  }
  if (e?.code === "23505" && e.hint === "messenger_customer_hidden") {
    // Müşteri bu kullanıcıya görünmez: kimlik verilmez, bağlama önerilmez.
    return { message: "Bu telefon başka bir çalışanın müşterisi. Yöneticinize danışın." };
  }
  return { message: toUserMessage(e) };
}

/**
 * Müşteri araması için PostgREST or() süzgeci (Müşteriler sayfasıyla aynı kural): harf varsa ad,
 * 3+ rakam varsa telefon. Aranacak bir şey yoksa null.
 */
export function customerSearchFilter(raw: string): string | null {
  const q = raw.replace(/[,()\\"%*_:]/g, " ").replace(/\s+/g, " ").trim();
  if (!q) return null;
  let digits = q.replace(/\D/g, "");
  if (digits.startsWith("90") && digits.length >= 6) digits = digits.slice(2);
  const hasLetters = /\p{L}/u.test(q);
  const parts: string[] = [];
  if (hasLetters || digits.length < 3) parts.push(`full_name.ilike.%${q}%`);
  if (digits.length >= 3) {
    parts.push(`phone.ilike.%${digits}%`);
    if (!hasLetters) parts.push(`phone_alt.ilike.%${digits}%`);
  }
  return parts.join(",");
}
