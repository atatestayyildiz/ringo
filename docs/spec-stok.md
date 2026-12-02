# Stok ve satış

Durum: kullanıcı onayladı (2026-12-02). Sıradaki: uygulama planı (writing-plans), sonra şerit 1.

## Amaç
Mağaza, elinden geçen her cihazın izini Ringo'da tutar: ne geldi, kimden ve hangi yolla geldi, kaça alındı, kime kaça satıldı, ne kâr bıraktı. İsimden, telefondan ya da IMEI'den geriye doğru sorgulanır.

Mağazanın çalışma şekli (kullanıcı anlatımı, 2026-12-02):
- **Hat akışı (asıl yol):** Meta reklamından gelen Ringo müşterisi mağazaya gelir. Operatör üzerinden kredi uygunluğuna bakılır. Uygunsa müşterinin hattına, tarifesine ek taksitli bir telefon çıkarılır (ör. 12 ayda 85.000 TL). Mağaza müşteriye kasadan nakit verir (ör. 50.000 TL), telefon mağazada kalır ve sonra satılır. Bu cihazın "kimden geldi" bilgisi o Ringo müşterisidir, maliyeti verilen nakittir.
- **Tedarikçi alışı:** telefon, tablet, saat, aksesuar tedarikçiden nakit ya da kartla alınır.
- **Satış:** cihazlar dükkâna gelen perakende alıcıya ya da başka bayi/toptancıya satılır (ikisi de olur).

## Kararlar
1. **Yetki (bağlayıcı kullanıcı kararı):** modül yalnız yönetici (`members.role = 'manager'`) hesaplarına görünür ve kullanılabilir. Çalışana açacak izin anahtarı, özellik bayrağı ya da ayar yoktur, eklenmez. Menü, sayfa, RLS ve RPC düzeyinde zorunlu.
2. **Para:** her alışta tutar ve ödeme şekli (nakit/kart) zorunlu; her satışta fiyat ve ödeme şekli (nakit/kart/havale) zorunlu. Kâr görünür. Kasa takibi yok. Vadeli alış ve tedarikçi borç takibi yok.
3. **Ürün = marka + model.** Renk, hafıza gibi ayrıntı yok ("Samsung A52", "iPhone 14 Pro Max"). Yönetici isterse kategoriye ek alan tanımlar (karar 5).
4. **Kategoriler yöneticinin:** başlangıçta Telefon, Tablet, Saat, Aksesuar gelir; yönetici ekler, adını değiştirir, sıralar, pasife alır.
5. **Ek alanlar (esnek):** kategori başına yönetici alan tanımlar: ad, tür (metin, sayı, seçim, tarih), zorunlu mu, seviye (model: ürün kartında bir kez; cihaz: her cihazda ayrı). Başlangıçta hiçbir kategoride ek alan yok.
6. **Takip türü (kategori ayarı):** `imei` (15 hane, her cihaz tek tek), `seri` (serbest seri no, her cihaz tek tek; saat gibi), `adet` (aksesuar; seri yok, sayı tutulur).
7. **Cari listesi:** tedarikçi ve toptan alıcı tek listede (kişi ya da firma). Bir cari hem satabilir hem alabilir. Arama akışına girmez.
8. **Alıcı üç türlü:** cari, Ringo müşterisi ya da perakende (ad zorunlu, telefon isteğe bağlı; Ringo müşteri listesine hiçbir şey eklenmez).
9. **Ringo müşterisine dokunulmaz:** stok işlemi müşterinin aşamasını, arama durumunu, atamasını değiştirmez; müşteri kaydı oluşturmaz.
10. **Silme yok:** alış ve satış iptal edilir (gerekçe zorunlu, ters hareket yazılır). Düzeltme = iptal + yeniden giriş.

11. **Hat taksiti mağazanın maliyeti değil:** taksiti müşteri operatöre öder; mağazanın maliyeti verilen nakittir. Operatör, taksit toplamı ve ay yalnız bilgi amaçlı, kâra girmez.
12. **Silinen müşteri (kullanıcı kararı 2026-12-02):** alış ve satış kaydına müşterinin adı ve telefonu kopyalanır (`customer_name`, `customer_phone`). `customer_id` bağı Ringo'nun bileşik biçiminde: `foreign key (tenant_id, customer_id) references customers (tenant_id, id) on delete set null (customer_id)`. Sütun listesi şart; yoksa `tenant_id` de boşaltılmaya çalışılır ve silme hata verir. Müşteri Ringo'dan silinirse bağlantı kopar, kopya kalır. Mevcut silme akışları değişmez. Arama kopya alanları da tarar.

### Şef kararları (builder kontrolünden; kullanıcı itiraz edebilir)
- Hat alışında bir müşteriden birden fazla cihaz çıkabilir: alış çok satırlı, her cihazın verilen nakdi ayrı girilir, toplam satırların toplamı.
- Alış tutarı 0 olabilir (takas, hediye), form uyarır. Satış fiyatı 0'dan büyük olmalı; maliyetin altında satış serbest, form "zararına satış" uyarısı gösterir.
- `serial2` de benzersizdir ve `serial` ile çapraz kontrol edilir (bir IMEI ne `serial` ne `serial2` olarak iki cihazda bulunamaz); arama ikisini de tarar.
- Adetli üründe alış iptali, o üründe alıştan sonra başka hareket varsa reddedilir ("Önce sonraki işlemleri iptal edin"); yoksa ortalama alış öncesine geri hesaplanır. Satış iptalinde adet, satıştaki kopya maliyetle geri girer ve ortalama ağırlıklı yeniden hesaplanır.
- Rapor yalnız `active` satışları sayar. Yeniden alınıp ikinci kez satılan cihaz her satışta kendi alış maliyetiyle ayrı kâr satırıdır.
- Kategorinin takip türü, kategoride (pasif dahil) hiç ürün yokken değişebilir. Pasif kategoride yeni ürün ve alış yapılmaz; stoktaki cihazlar satılabilir, aranabilir.
- Yönetici kiracının tüm müşterilerini zaten görür; `stock_search` müşteri tarafında yalnız ad, telefon ve id döndürür.
- Yetki yardımcıları mevcuttur: `auth_is_manager()` aktif ve kilitsiz yöneticiyi doğrular, `auth_unlocked()` Messenger migration'ında kullanılıyor. Rol yalnız `manager` / `agent`.

## Kapsam dışı
Kasa, gün sonu, vadeli alış/borç/cari bakiye, fatura/KDV, çok şube, barkod okuyucu, Excel ile toplu stok içe aktarma, kısmi iade (iade tüm satışı iptal eder), çalışan erişimi, renk/hafıza sabit alanları, Raporlar sayfasına stok kartı eklemek.

## Veri modeli
Tüm tablolarda `tenant_id`, RLS açık. Okuma politikası: `tenant_id = auth_tenant_id() and auth_is_manager() and auth_unlocked()`. `authenticated` rolüne yalnız `select`; insert/update/delete yetkisi yok, yazma yalnız RPC. Para `numeric(12,2)`, TL, negatif olamaz. Metin karşılaştırmaları için `_norm` sütunları (küçük harf, Türkçe katlama; mevcut arama yardımcısı varsa o kullanılır).

- `stock_categories`: name (kiracıda benzersiz), tracking (`imei` | `serial` | `qty`), sort, is_active. `tracking` yalnız kategoride hiç ürün yokken değişir.
- `stock_category_fields`: category_id, key (otomatik, değişmez), label, type (`text` | `number` | `select` | `date`), options text[] (seçim için), required, level (`product` | `unit`), sort, is_active. Alan silinmez, pasife alınır; eski değerler kalır.
- `stock_products` (stok kartı): category_id, brand, model, attrs jsonb (model seviyesi alanlar), is_active. Kiracı + kategori + normalize marka + model benzersiz. Adetli ürünlerde ek olarak: qty_on_hand (≥ 0), avg_cost (ağırlıklı ortalama).
- `stock_units` (fiziksel cihaz, imei/seri kategorileri): product_id, serial (imei türünde 15 hane + Luhn; seri türünde 3-40 karakter), serial2 (isteğe bağlı ikinci IMEI), attrs jsonb (cihaz seviyesi alanlar), status (`in_stock` | `sold`), cost (son alış maliyeti), last_purchase_id. `(tenant_id, serial)` benzersiz. Satılmış bir cihaz yeniden alınırsa aynı satır kullanılır (geçmiş tek zincirde kalır); stoktaki cihaz yeniden alınamaz.
- `stock_parties` (cari): kind (`firm` | `person`), name, phone (isteğe bağlı, Ringo telefon biçimi), note, is_active.
- `stock_purchases`: source (`supplier` | `line`), party_id (supplier ise zorunlu), customer_id (line ise zorunlu, Ringo müşterisi), payment_method (`cash` | `card`), purchased_on (tarih, varsayılan bugün), total, note, line alanları (isteğe bağlı): operator (`VF` | `TC` | `TT`), installment_total, installment_months; status (`active` | `cancelled`), cancel_reason, cancelled_at/by, created_by.
- `stock_purchase_lines`: purchase_id, product_id, unit_id (seri takipli) ya da qty (adetli), unit_cost.
- `stock_sales`: buyer_kind (`party` | `customer` | `retail`), party_id / customer_id / retail_name + retail_phone, payment_method (`cash` | `card` | `transfer`), sold_on, total, note, status, cancel_reason, cancelled_at/by, created_by.
- `stock_sale_lines`: sale_id, product_id, unit_id ya da qty, unit_price, unit_cost (satış anında kopyalanır; adetlide o anki avg_cost).
- `stock_movements` (yalnız ekleme; update/delete tetikleyiciyle engelli): product_id, unit_id, qty_delta, kind (`purchase` | `sale` | `purchase_cancel` | `sale_cancel`), ref_type, ref_id, created_by, created_at. Geçmiş ve zaman çizelgesi buradan okunur.
- Stok olayları mevcut `audit_log`'a **yazılmaz**: `view_team` yetkili çalışanın açabildiği rapor fonksiyonları bu tabloyu security definer olarak okuyor (ör. `20261004001100_report_scope_view_team.sql`). Kim, ne zaman bilgisi `stock_movements`, `created_by`, `cancelled_by` sütunlarında tutulur. Kategori ve alan değişikliklerinde `updated_by` ve `updated_at` tutulur.

## RPC'ler
Hepsi `security definer`, başta `auth_is_manager()` kontrolü (değilse `42501`), `revoke ... from public, anon` + `grant ... to authenticated`. `_` önekli iç yardımcılar authenticated'a kapalı. Hata metinleri Türkçe; sunucu action'ı ham metni göstermez.

- Kategori/alan: `stock_save_category`, `stock_reorder_categories`, `stock_save_field`, `stock_reorder_fields`.
- Kart ve cari: `stock_save_product`, `stock_save_party`.
- `_stock_validate_attrs(category, level, attrs)`: tanıma göre tür, zorunluluk, seçim değeri kontrolü; tanımsız anahtar reddedilir.
- `stock_create_purchase(header jsonb, lines jsonb)`: tek işlem; seri kontrolü (yeni → satır oluşur; satılmış → aynı satır stoğa döner; stokta → hata), adetlide qty_on_hand ve avg_cost güncellenir, hareket yazılır, toplam satırlardan hesaplanır.
- `stock_create_sale(header jsonb, lines jsonb)`: cihaz stokta olmalı, adet yetmeli, maliyet kopyalanır, hareket yazılır.
- `stock_cancel_purchase(id, reason)`: yalnız tüm cihazları hâlâ stoktaysa ve adetli ürün yeterliyse; ters hareket, avg_cost yeniden hesaplanır.
- `stock_cancel_sale(id, reason)`: cihazlar stoğa döner, adet geri eklenir.
- Sorgular: `stock_search(q)` (IMEI/seri parçası, marka/model, cari adı/telefonu, perakende adı/telefonu, Ringo müşteri adı/telefonu), `stock_unit_history(unit_id)`, `stock_customer_history(customer_id)`, `stock_party_history(party_id)`, `stock_report(from, to)` (alış toplamı, satış toplamı, kâr; kategoriye ve kaynağa (hat/tedarikçi) göre kırılım; satış satırı listesi).

## Ekranlar
Masaüstü kenar menüde yeni **"Stok"** grubu (yalnız yöneticide görünür; "Günlük iş" ve "Yönetim"in altında), mobil menüde aynı öğeler. Sayfalar sunucuda yönetici değilse 404 verir. Tasarım dili `tasarim/bugun.html`, marka rengi `--brand`, UI metni Türkçe, em dash yok.

- **Stok** (`/stok`): üstte sorgu kutusu (IMEI, ad, telefon) ve sayılar (stoktaki cihaz, stok değeri, bu ay kâr). Sekmeler: "Stoktakiler" (cihaz satırları + adetli ürünler), "Stok kartları" (marka/model listesi, ekle/düzenle). Kategori süzgeci hap biçiminde. "Alış yap" ve "Satış yap" birincil düğmeler.
- **Alış** penceresi/sayfası: önce kaynak seçimi: "Müşteri hattından" ya da "Tedarikçiden".
  - Müşteri hattından: Ringo müşterisi ara/seç (ad/telefon), cihaz (kart seç ya da yeni marka/model), IMEI, verilen nakit, ödeme şekli, isteğe bağlı operatör + taksit toplamı + ay.
  - Tedarikçiden: cari seç ya da hızlı ekle, satır satır ürün (IMEI'li ise IMEI, adetli ise adet), birim fiyat, ödeme şekli. Toplam canlı hesaplanır.
- **Satış** penceresi/sayfası: IMEI yaz ya da stoktan seç, adetli ürün ekle, birim fiyat (maliyet ve kâr yanında küçük gösterilir), alıcı (cari / Ringo müşterisi / perakende), ödeme şekli.
- **İşlemler** (`/stok/islemler`): alış ve satışların tarih sıralı listesi, tür/dönem süzgeci, satıra tıklayınca ayrıntı ve "İptal et" (gerekçe sorulur). İptal edilenler üstü çizili, rozetli.
- **Cihaz geçmişi** (`/stok/cihaz/[id]`): zaman çizelgesi: alındı (kimden, kaça, nasıl), satıldı (kime, kaça, kâr), iptaller, yeniden alımlar.
- **Cariler** (`/stok/cariler`): liste, ekle/düzenle, cariye tıklayınca aldıkları ve sattıkları.
- **Rapor** (`/stok/rapor`): dönem seçimi; alış, satış, kâr kartları; kategori ve kaynak kırılımı; satış satırları (cihaz, alış, satış, kâr). Excel/CSV dışa aktarma Müşteriler'deki mevcut kalıpla.
- **Stok ayarları** (`/stok/ayarlar`): kategoriler (ad, takip türü, sıra, aktif) ve her kategorinin ek alanları.
- **Müşteri kartı entegrasyonu:** Müşteriler detay panelinde yalnız yöneticiye görünen "Stok" bloğu: bu müşterinin hattından gelen cihazlar (IMEI, tarih, verilen nakit, satıldıysa kime) ve bu müşteriye satılanlar. Blokta "Hattından cihaz al" düğmesi alış formunu müşteri seçili açar. Çalışan bu bloğu görmez, sorgusu da boş/yetkisiz döner.

## Canlıya alma
1. Tek ekleme yönlü migration (`2026120X000100_stok.sql`): tablolar, RLS, tetikleyiciler, RPC'ler, mevcut kiracılara 4 başlangıç kategorisi (Telefon/imei, Tablet/imei, Saat/serial, Aksesuar/qty). Eski migration'a dokunulmaz, DB sıfırlanmaz. Yeni kiracı oluşturma akışı varsa başlangıç kategorilerini o da ekler; yoksa boş kategoride ekran "Kategori ekle" gösterir.
2. Yerelde tam kapı: pgTAP, Vitest, ilgili e2e, lint, typecheck.
3. Bağımsız güvenlik incelemesi (Opus): yetki, RLS, RPC.
4. `db push` canlıya (migration önce; menü kodu henüz yokken zararsız), ardından kod `git push` ile Vercel.
5. Kullanıcı kendi yönetici hesabıyla dener; çalışan hesabıyla menünün ve `/stok`'un görünmediği canlıda kontrol edilir.
Geri alma: kod geri alınır (menü kaybolur); tablolar veriyle kalır.

## Testler
- **pgTAP:** her tabloda RLS açık; çalışan (tüm izin anahtarları açık olsa bile) hiçbir stok tablosunu okuyamaz ve hiçbir stok RPC'sini çalıştıramaz; kilitli ya da pasif yönetici de çalıştıramaz; başka kiracı verisi görünmez; IMEI biçimi + Luhn; seri benzersizliği; satılan cihazın yeniden alımı aynı satırı kullanır; stoktaki cihaz ikinci kez alınamaz; stokta olmayan cihaz satılamaz; adet eksiye düşmez; avg_cost hesabı; satışta maliyet kopyası; alış iptali (cihaz satılmışsa reddedilir); satış iptali stoğu geri verir; hareket tablosu update/delete reddeder; ek alan doğrulaması (zorunlu, tür, seçim, tanımsız anahtar); kategori takip türü ürün varken değişmez; müşteri kaydına (aşama, durum, atama) dokunulmadığı; stoğa bağlı müşteride `delete_customer`, toplu silme ve tümünü sil başarılı olur, ad ve telefon kopyası kalır; `view_team` yetkili çalışan hiçbir rapor ya da Yönetim fonksiyonunda stok verisi görmez; kâr raporu toplamları.
- **Vitest:** IMEI biçim/Luhn yardımcısı (form uyarısı için), para biçimi, ek alan formu üretimi, hata metni çevirisi.
- **e2e (Playwright):** yönetici: kategori + alan ekle, tedarikçiden alış, müşteri hattından alış (müşteri kartından), satış, IMEI ile sorgu, satış iptali, rapor. Çalışan: menüde Stok yok, `/stok` 404, müşteri kartında Stok bloğu yok. Kurgusal ad, telefon ve geçerli Luhn'lu kurgusal IMEI.

## Şeritler
Aynı anda en fazla 2 yazan şerit; her şerit tek ekran ya da tek migration.
1. **DB şeması (Opus):** migration + pgTAP. Diğer her şey buna bağlı.
2. **Stok ayarları + Cariler ekranı (Sonnet, 1'den sonra):** `/stok/ayarlar`, `/stok/cariler`, kenar ve mobil menüde "Stok" grubu, yönetici sayfa koruması (ortak yardımcı).
3. **Stok ekranı + stok kartları (Sonnet, 1'den sonra, 2 ile paralel):** `/stok`, ek alan formu bileşeni.
4. **Alış ve satış formları (Sonnet, 2 ve 3'ten sonra).**
5. **İşlemler + iptal + cihaz geçmişi + sorgu (Sonnet, 4'ten sonra).**
6. **Müşteri kartı Stok bloğu + Rapor (Sonnet, 4'ten sonra, 5 ile paralel).**
7. **Bağımsız güvenlik incelemesi (Opus), tam e2e, canlıya alma.**

## Yaklaşımlar (seçim kaydı)
- **A. Esnek ek alanlar (seçildi):** kategori başına yönetici tanımlı alanlar, değerler jsonb, DB doğrular; marka/model/IMEI sabit sütun. Kullanıcı isteğini (alanları yönetici düzenler) yazılım değişikliği olmadan karşılar.
- B. Sabit alanlar + not: basit ama kategori alanları yönetilemez.
- C. Satır başına alan (EAV): A kadar esnek, sorgu ve doğrulama ağır.

## Uygulayana kalanlar
Bileşen ayrımı, sayfa düzeni ayrıntıları, ikonlar, sayfa boyutları, `_norm` için mevcut yardımcıyı bulup kullanmak, alış/satışın pencere mi ayrı sayfa mı olacağı (mobilde tam ekran).
