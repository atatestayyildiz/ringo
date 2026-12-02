/** "Ringo'da yenilikler" içeriği. Yeni sürüm notu: CURRENT_NOTE_ID'yi değiştir (biçim ^[a-z0-9-]{1,40}$) ve maddeleri yenile. */
export const CURRENT_NOTE_ID = "2026-12-03";
export const NOTE_TITLE = "Ringo'da yenilikler";

export type NoteItem = {
  title: string;
  text: string;
  /** Varsa yalnız has_feature(feature) true olan kullanıcıya gösterilir. */
  feature?: string;
};

export const NOTE_ITEMS: NoteItem[] = [
  {
    title: "Menü artık solda",
    text: "Sayfalar bilgisayarda sol kenarda iki grupta duruyor: Günlük iş ve Yönetim. Alttaki Daralt düğmesiyle menüyü küçültebilirsiniz. Telefonda menü yine üstteki düğmeden açılır.",
  },
  {
    title: "Huni yenilendi",
    text: "Aşamalar dükkandaki gerçek akışa göre düzenlendi: Dükkana gelecek, Her yer olumsuz, Kabul etmedi, Düşünecek, İşlem tamam. Müşteri gelince sorgu sonucunu doğrudan işaretleyin. Telefonda İlgilenmiyor diyen müşteri artık huniye girmez.",
  },
  {
    title: "Randevuya gelmeyenler",
    text: "Randevu gününden 7 gün geçip dükkana gelmeyen müşteri yeniden aranacaklar listesine döner. Bugün'de Gecikenler etiketiyle ayrı görünür, satırında Randevuya gelmedi yazar. Bu dönüş arama hakkından düşmez. Birikmiş yaklaşık 1100 kişi var. Her sabah dağıtımla birlikte randevusu en eski olan 50 kişi listeye eklenir; ilk 50 kişi 2 Aralık akşamı eklendi. Liste yaklaşık 3 haftada erir.",
  },
  {
    title: "Mesajlar",
    text: "Facebook sayfasına gelen Messenger mesajlarını Ringo'dan okuyup cevaplayabilirsiniz. Mesaj atan kişiyi tek tıkla müşteri olarak ekleyip randevu verebilirsiniz. Hazır cevaplar için yazma kutusuna / yazın.",
    feature: "messenger",
  },
  {
    title: "Küçük düzenlemeler",
    text: "Müşteriler'de Müsaitken filtresi günü belli olmayan randevuları gösterir. Bugün'de Tekrar aranacaklar kartı kendi içinde kayar.",
  },
];
