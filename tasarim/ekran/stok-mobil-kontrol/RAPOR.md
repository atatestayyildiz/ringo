# Stok modülü mobil kontrol (375x812), 2026-12-02

Yöntem: yerleşik tarayıcı, yerel dev sunucu (3200, başka şeritten zaten çalışıyordu, dokunulmadı). Yönetici hesabı, seed PIN. Görüntüler bu klasörde.

## Sorunlar (önem sırasıyla)
1. **Alt uygulama menüsü 9 öğe, sığmıyor.** `nav.nav` 351px alan, içerik 434px. "Ayarlar" (354-398) kısmen, "Stok" (402-446) tamamen ekran dışında (375px). Kaydırılamıyor (overflow visible). Mobilde Stok'a alt menüden ulaşılamıyor. Tüm sayfalarda. Görüntü: stok.jpg (sağda yarım dişli ikonu).
2. **Satış sayfası: yapışkan toplam çubuğu alt menünün altında kalıyor.** `.ss-bar` sticky bottom:0; alt menü fixed top 742-798. Sayfa kaydırılırken "Satışı kaydet"/"Vazgeç" (y 750-800) menünün arkasında, tıklanamaz; yalnız en alta inince görünür. Alış sayfasındaki `.al-bar` doğru (menünün üstünde, top 646). Görüntü: satis-bar-nav-ortusme.jpg, satis-son.jpg.
3. **Stok listesi tablosu (/stok, stoktakiler):** satır sonundaki "Sat" butonu kesik, kaydırma ipucu yok (kapsayıcı 311, içerik 333; kartlar sekmesinde 348). Görüntü: stok-liste.jpg.
4. **Ayarlar, ek alan tablosu:** `.stk-table` 379px, kapsayıcı 311px, overflow visible. Tablo kartın dışına taşıyor (body scrollWidth 411), "Sıra" sütunu ve olası düzenle sütunu kesik, kaydırılamıyor. Görüntü: ayarlar-ek-alan.jpg.
5. **Rapor, "Satış satırları" tablosu:** 420px içerik / 311px kapsayıcı; Satış ve Kâr sütunları kesik (kaydırılabilir ama ipucu yok); tarih sütunu 3 satıra kırılıyor. Cariler tablosu da yatay kaydırmalı (Durum sütunu kesik). Görüntü: rapor-tablo.jpg, cariler.jpg.
6. **Dokunma hedefleri <40px:** StokNav sekmeleri 37px yükseklik; filtre hapları 29-34px (Satış kategori hapları 29px, İşlemler 32px, Cariler 32px); Ayarlar sıra okları 28x28; cihaz sayfasında "İşlemi aç" bağlantıları ~15px, kaynak linkleri 18px; Alış'ta operatör hapı 32px; Satış satırındaki "x" küçük. Kayıt/ana butonlar yeterli (44-50px).
7. **StokNav sekme çubuğu:** yatay kaydırmalı (520/343); "Cariler" ve "Ayarlar" görünmüyor, kesik "Rapor" dışında ipucu yok; Cariler/Ayarlar sayfalarında aktif sekme ekran dışında.
8. Alt menü, sayfa sonu içeriğini örtmüyor (belge alt boşluğu ~160px, tamam); İşlemler satırlarında bazı hücre metinleri 287px'e sığmayıp kırpılıyor (3 satır, "Deneme ... Seri S" uzun cari adı, TD overflow).

## Sorunsuz
Yatay sayfa taşması yok (documentElement.scrollWidth = 375) hiçbir sayfada; en küçük yazı 11.5px (İşlemler), diğerleri >=12px. Alış (iki mod), Sorgu (boş ve sonuçlu), Cihaz geçmişi, Rapor kartları, İşlemler kart listesi, Müşteri kartı Stok bloğu (boş durum) düzgün. Stok bloğunun dolu hali (geçmişi olan müşteri) görülmedi.

## Not
Dev sunucusu başka şeride ait olduğu için durdurulmadı. Viewport desktop'a döndürüldü. Kod/DB'ye dokunulmadı.
