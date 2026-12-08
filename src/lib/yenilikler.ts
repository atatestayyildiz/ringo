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
    title: "Cihaz talepleri",
    text: "Menüde yeni Cihazlar sayfası var. Müşterinin hattından bayiden istenen cihazı kaydedin: müşteri, operatör, marka ve model, bayi. IMEI gelince ekleyin, bayi cihazı getirince Geldi deyin. Herkes kullanabilir.",
  },
  {
    title: "Geciken cihaz uyarısı",
    text: "Bayiden istenen cihaz 7 gün içinde gelmezse Geciken olarak görünür. Bugün'de kırmızı kartla, menüde sayıyla çıkar. Süreyi yönetici Ayarlar'dan değiştirebilir.",
  },
  {
    title: "Bayiler ve müşteri kartı",
    text: "Cihaz aldığınız bayileri Cihazlar sayfasındaki Bayiler bölümünden ekleyin. Müşteri kartında o müşterinin cihaz talepleri görünür, Cihaz talebi aç düğmesiyle doğrudan kayıt açabilirsiniz.",
  },
  {
    title: "Stok sayfası kaldırıldı",
    text: "Stok, alış ve satış ekranları yerini Cihaz taleplerine bıraktı. Eski kayıtlar silinmedi, saklanıyor.",
  },
];
