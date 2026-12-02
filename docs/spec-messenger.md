# Messenger mesajları

Durum: kararlar kullanıcıyla netleşti (2026-12-02). Uygulama onayı bekliyor.

## Amaç
Personel, Facebook sayfasına gelen Messenger mesajlarını Ringo'da Messenger'a olabildiğince benzeyen bir ekranda okur ve cevaplar. Mesaj atan kişi tek tıkla müşteri olur ve doğrudan randevu sürecine ("Dükkana gelecek") alınır.

Facebook gelen kutusu başka siteye gömülemez; ekran Ringo'nun, veri Facebook'tan (webhook + Graph). Kapsam yalnız Messenger (Instagram yok).

Meta durumu (2026-11-09 doğrulandı): "Ringo Başvuru" uygulaması Standart erişimle `pages_messaging` iznine sahip, App Review gerekmedi. Okuma ve Send API ile gönderme denendi, çalışıyor. Yeni süresiz anahtar yalnız `.env.deploy`'da; Vercel'deki `META_ACCESS_TOKEN` eski.

## Kararlar
1. **Özellik bayrağı:** Messenger önce yalnız yöneticinin (kullanıcının kendi hesabı) görüp kullanabileceği şekilde canlıya çıkar. Kullanıcı onaylayınca tüm aktif personele açılır. Bayrak hem menüyü hem veriyi korur (RLS ve RPC).
2. **Yetki:** bayrak açık olan tüm aktif personel görür ve cevaplar. Her giden mesajda yazan personelin adı görünür.
3. **Atama yok:** ortak gelen kutusu, okunmamış rozeti (menüde ve listede).
4. **Giden:** yalnız metin. Gelen fotoğraflar görünür (Meta bağlantıları süreli; gelişte Supabase Storage'a kopyalanır). Diğer gelen ekler (ses, dosya, konum) "Desteklenmeyen ek" satırıyla görünür.
5. **Hazır cevaplar:** yönetici Ayarlar'dan başlık + metin olarak tanımlar, sıralar, siler. Yazma kutusunda düğmeyle ya da `/` ile seçilir, metne eklenir (göndermeden önce düzenlenebilir).
6. **Bildirim:** yeni gelen mesajda bayrağı açık tüm aktif personele web push (mevcut `src/lib/push`). Profil'de kişisel aç/kapa. Aynı konuşmadan art arda gelen mesajlar birleştirilir (dakikada en fazla bir bildirim).
7. **24 saat kuralı (Meta):** müşterinin son mesajından 24 saat sonra cevap yazılamaz. Başlıkta "Cevap için X sa kaldı"; süre dolunca yazma kutusu kapanır, nedeni yazılır.
8. **Business Suite birlikte kullanılır:** oradan yazılanlar `message_echoes` ile Ringo'ya düşer, "Business Suite" etiketiyle. Okundu durumu eşlenmez.
9. **Müşteriye hızlı geçiş:**
   - **Müşteri olarak ekle ve randevu ver:** tek pencere. Ad Messenger'dan dolu gelir (düzenlenebilir); telefon zorunlu (Messenger telefon vermez, mesaj metninde telefon geçerse öneri olarak doldurulur); randevu günü ve saati ya da "Günü belli değil". Kaydet: müşteri oluşur, "Dükkana gelecek" aşamasına girer, konuşmaya bağlanır, kaynağı "Messenger" olur. Tek DB işlemi. Telefon mevcut bir müşteriyle eşleşirse yeni kayıt açılmaz, "Mevcut müşteriye bağla"ya yönlendirilir.
   - **Mevcut müşteriye bağla:** ad/telefonla arama, seç, bağla.
   - Bağlı konuşmanın başlığında müşteri hapı (tıklayınca müşteri kartı). Müşteri kartından konuşmaya bağlantı yapılmaz (kullanıcı kararı 2026-12-02: konuşmayı her zaman müşteri başlatır, giriş noktası Mesajlar).

## Ekran (`/mesajlar`)
Messenger web arayüzünü örnek alır:
- **Sol: konuşma listesi.** Baş harfli avatar (Meta profil fotoğrafı izni yok), ad, son mesaj özeti ("Sen: ..." giden için), göreli zaman, okunmamışsa kalın yazı + nokta. Üstte arama ve "Tümü / Okunmamış / Müşteri olmayan" süzgeci. En yeni üstte.
- **Sağ: sohbet.** Gelen balonlar solda gri, giden sağda marka renginde; ardışık balonlar gruplanır; gün ayraçları ("Bugün", "Dün", tarih); giden balon altında küçük yazan adı ve kaynak (Ringo / Business Suite); gönderiliyor / gönderilemedi (tekrar dene) durumu. Fotoğraf balonu tıklayınca büyür.
- **Başlık:** ad, müşteri hapı ya da "Müşteri olarak ekle" ve "Bağla" düğmeleri, 24 saat göstergesi.
- **Yazma kutusu:** çok satırlı, Enter gönderir, Shift+Enter yeni satır; hazır cevap düğmesi.
- **Canlı:** yeni mesajlar sayfa yenilemeden gelir (Supabase Realtime).
- **Mobil:** tek sütun; listeden konuşmaya geçiş, geri düğmesi.
- Tasarım dili `tasarim/bugun.html` (token, açık/koyu tema); marka rengi `--brand`.

## Teknik
- **Bayrak altyapısı (genel, sonraki modüller de kullanır):** `feature_flags` tablosu (`tenant_id`, `key`, `audience` = off / members / all, `member_ids uuid[]`), `has_feature(key)` DB fonksiyonu (çağıran üyenin erişimi). Yönetim yalnız yönetici (RPC). Menü ve sayfa sunucuda `has_feature` ile korunur.
- **Tablolar** (her birinde `tenant_id`, RLS açık, okuma = kiracı üyesi ve `has_feature('messenger')`; yazma yalnız RPC ya da servis):
  - `messenger_threads`: page_id, psid (kiracı içinde benzersiz), ad, customer_id (null olabilir), last_inbound_at, last_message_at, last_snippet, unread_count.
  - `messenger_messages`: thread_id, mid (benzersiz, idempotent), yön (in/out), kaynak (ringo/business_suite), metin, gönderen üye (Ringo'dan giden), durum (sent/failed), created_at.
  - `messenger_attachments`: message_id, tür, storage_path.
  - `quick_replies`: başlık, metin, sıra.
  - Okunma: kişisel değil, konuşma bazında (ortak kutu); konuşma açılınca `unread_count = 0`.
- **Webhook:** mevcut Meta webhook (`src/lib/meta/process.ts`, imza doğrulaması mevcut) `entry[].messaging` olaylarını işler: message, message_echoes. Mesajlar bayrak kapalıyken de saklanır (açıldığında geçmiş hazır olsun). Sayfa aboneliğine `messages`, `message_echoes` alanları eklenir (Graph, Claude yapar).
- **Gönderme:** sunucu action'ı → DB fonksiyonu yetki, bayrak ve 24 saat kontrolü → Send API `POST /{page}/messages` (`messaging_type: RESPONSE`) → sonuç kaydı. Ham Graph/DB hatası Türkçe mesaja çevrilir.
- **Müşteri ekle + randevu:** tek RPC (müşteri oluştur, aşama `appointment`, gün/saat, konuşmaya bağla, telefon çakışma kontrolü). Mevcut müşteri oluşturma ve randevu kurallarını yeniden yazmaz, çağırır.
- **Geri doldurma:** kurulumda mevcut konuşmalar bir kez Graph `/{page}/conversations?platform=messenger` ile alınır (son 90 gün).
- **Yayın:** Vercel `META_ACCESS_TOKEN` yeni anahtarla değiştirilir (Vercel erişimi gerekiyor; mevcut `VERCEL_TOKEN` takıma erişemiyor).

## Test
- pgTAP: RLS ve kiracı ayrımı, bayrak (kapalıyken okuma/yazma yok, yalnız listedeki üye), 24 saat, idempotent mid, müşteri ekle + randevu RPC'si (telefon çakışması dahil), hazır cevap yetkisi.
- Vitest: webhook ayrıştırma (message, echo, ek), imza, 24 saat hesabı, telefon önerisi.
- e2e: liste, konuşma açma, cevap, hazır cevap, müşteri olarak ekle ve randevu ver. Kurgusal ad/telefon.

## Şeritler
1. DB (Opus): bayrak altyapısı + Messenger tabloları + RPC'ler + hazır cevaplar + pgTAP.
2. Webhook, gönderme, geri doldurma, bildirim (Sonnet, 1'den sonra).
3. `/mesajlar` ekranı (Sonnet, 1'den sonra; 2 ile paralel).
4. Müşteri ekle + randevu penceresi, müşteri kartı bağlantısı, hazır cevap ayar ekranı (Sonnet, 3'ten sonra).
5. Bağımsız güvenlik incelemesi (Opus), canlıya yalnız yöneticiye açık yayın, kullanıcı denemesi.
