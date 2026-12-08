/** "Ringo'da yenilikler" içeriği. Yeni sürüm notu: CURRENT_NOTE_ID'yi değiştir (biçim ^[a-z0-9-]{1,40}$) ve maddeleri yenile. */
export const CURRENT_NOTE_ID = "2026-12-08";
export const NOTE_TITLE = "Ringo'da yenilikler";

export type NoteItem = {
  title: string;
  text: string;
  /** Varsa yalnız has_feature(feature) true olan kullanıcıya gösterilir. */
  feature?: string;
};

export const NOTE_ITEMS: NoteItem[] = [
  {
    title: "Cihazlar",
    text: "Stok sayfası kalktı, yerine Cihazlar sayfası geldi. Artık herkes kullanabilir. Müşteri için bayiden cihaz istendiğinde buraya yazılır. Hangi cihaz, hangi bayiden gelecek, geldi mi, hepsi tek yerde görünür.",
  },
  {
    title: "Nasıl kullanılır?",
    text: "1. Cihazlar sayfasında Yeni talep düğmesine bas. 2. Müşteriyi bul. Operatörü, cihazı ve bayiyi seç. Kaydet. 3. Bayi IMEI numarasını gönderince talebe ekle. 4. Cihaz dükkana gelince Geldi düğmesine bas. Bu kadar.",
  },
  {
    title: "Geciken cihaz",
    text: "Cihaz 7 gün içinde gelmezse kırmızı uyarı çıkar. Bugün sayfasında ve menüde görünür.",
  },
  {
    title: "Bayiler",
    text: "Cihaz alınan bayileri bir kez ekle: Cihazlar sayfası, Bayiler bölümü. Sonra listeden seçersin. Müşteri kartını açınca o müşterinin cihazları da görünür.",
  },
];
