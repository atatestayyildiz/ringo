# Cihaz talebi takibi (stok modülünün yerine)

Durum: kullanıcı onayladı (2026-12-08), uygulanıyor. Kaynak: mağaza sahibi Osman ile görüşme (kullanıcı aktardı, 2026-12-08).

## Amaç
Mağaza, nakit ihtiyacı olan Ringo müşterisine operatörü üzerinden (Turkcell, Vodafone, Türk Telekom) taksitli cihaz başvurusu yapar. Onaylanınca müşteriye anlaşılan nakit verilir ve cihaz çevredeki bir bayiden istenir. Bayi önce IMEI'yi iletir, cihazı 5-10 gün içinde elden teslim eder. Cihaz sözleşmeyle mağazaya (Birey İletişim) geçer, mağaza onu toptancıya satar; bu kısım Ringo'da izlenmez.

Osman'ın Ringo'dan istediği yalnız şu:
- Hangi müşterinin işleminden, hangi IMEI'li hangi cihaz alındı.
- Cihaz hangi bayiden gelecek.
- Cihaz geldi mi.
- 7 gün içinde "geldi" kaydı yapılmadıysa geciken cihaz uyarısı.

Bu işi her çalışan yapabilmeli, yalnız yönetici değil.

## Hedefler
- Bir cihaz talebini 1 dakikadan kısa sürede kaydetmek (müşteri, cihaz, bayi, operatör; IMEI sonradan da girilebilir).
- Bekleyen ve geciken talepleri herkesin tek bakışta görmesi; Bugün ekranında geciken sayısı.
- Bayi teslim ettiğinde dükkândaki herhangi bir çalışanın IMEI ile talebi bulup "Geldi" demesi.

## Hedef dışı
- Fiyat, verilen nakit, taksit tutarı, maliyet, satış, kâr, stok. Cihaz geldikten sonrası izlenmez.
- Bildirim (SMS, e-posta, push). Uyarı yalnız ekranda.
- Ringo'da kaydı olmayan müşteri için talep (kullanıcı kararı: müşteri her zaman Ringo'da).

## Anti-hedefler (çalışsa bile başarısızlık sayılır)
- Çalışanın fiyat/kâr içeren eski stok tablolarına erişebilmesi.
- Talep kaydının müşterinin aşamasını, arama durumunu, atamasını değiştirmesi.
- Geciken cihazın gözden kaçması (sayaç yalnız bir alt sayfada kalırsa).

## Yaklaşımlar
1. **Yeni ayrı tablolar (SEÇİLDİ, kullanıcı kararı 2026-12-08).** `device_requests` ve `device_dealers`; her aktif üyeye açık, RPC ile yazılır. Eski stok tabloları dokunulmadan kalır, arayüzden kalkar. Yetki basit, fiyat içeren tablolar çalışana hiç açılmaz. Eksi: stok kodu (katalog önerisi hariç) yeniden kullanılmaz.
2. Stok alışını genişletmek ("müşteri hattından" alışa bekliyor durumu + bayi). Reddedildi: yalnız yönetici için kurulan, maliyet/kâr tutan tabloların yetkisini çalışana göre yeniden kesmek güvenlik riski; istenmeyen stok mantığı (stoğa giriş, satış, iptal zinciri) yeni akışa bulaşır.
3. Müşteri kaydına alan/aşama olayı olarak tutmak. Elenmiş: bir müşteriden birden çok cihaz çıkabilir, bayi ve gecikme listesi kurulamaz.

## Kararlar
1. **Yerine geçer (kullanıcı kararı 2026-12-08):** Bu takip stok modülünün yerine geçer. Stok menüsü, sayfaları (`/stok/*`), müşteri kartındaki Stok bloğu ve stok CSV dışa aktarımı kaldırılır. Stok tabloları, verisi ve RPC'leri silinmez (eski migration'a dokunulmaz, DB sıfırlanmaz); kullanılmaz halde kalır.
2. **Müşteri her zaman Ringo'da (kullanıcı kararı):** talep bir `customers` satırına bağlıdır. Müşteri adı ve telefonu talebe kopyalanır; müşteri silinirse bağ `on delete set null (customer_id)` ile kopar, kopya kalır (stok karar 12 kalıbı, bileşik FK sütun listesiyle).
3. **Yetki (kullanıcı kararı):** her aktif, kilitsiz üye (yönetici ve çalışan) talep açar, düzenler, "Geldi" der, iptal eder, bayi ekler/düzenler.
4. **Görünürlük (Şef önerisi 2026-12-08, kullanıcı itiraz etmedi):** talep listesi mağaza genelidir; her üye tüm talepleri görür (müşteri adı + telefon kopyası dahil). Müşteri kartını açma kuralı bugünkü gibi (`auth_can_view_customer`); listedeki müşteri adı yalnız görme yetkisi varsa karta bağlantıdır.
5. **Alanlar:** müşteri, operatör (`VF` | `TC` | `TT`, zorunlu), marka + model (zorunlu, metin), IMEI (isteğe bağlı; girildiyse 15 hane + Luhn), bayi (zorunlu), talep tarihi (varsayılan bugün, geleceğe olamaz), not (isteğe bağlı). Kim açtı, kim "Geldi" dedi, kim iptal etti ve ne zaman tutulur.
6. **Durumlar:** `waiting` (bekliyor) → `arrived` (geldi) ya da `cancelled` (iptal, gerekçe zorunlu). "Geldi" için IMEI girilmiş olmalı. Geliş tarihi varsayılan bugün, talep tarihinden önce ve gelecekte olamaz.
7. **Gecikme:** `waiting` ve `bugün (Europe/Istanbul) - talep tarihi > device_delay_days` ise geciken. `tenant_settings.device_delay_days` varsayılan 7 (1-60), yalnız yönetici Ayarlar'dan değiştirir. Geciken ayrı durum değil, sorguda hesaplanır.
8. **IMEI tekilliği:** aynı kiracıda iptal edilmemiş iki talepte aynı IMEI olamaz (kısmi benzersiz indeks). İptal edilen talebin IMEI'si yeniden kullanılabilir.
9. **Cihaz seçimi:** marka ve model metin olarak talepte tutulur. Form, stok kataloğundaki (`stock_products`, takip türü `imei` ya da `serial` olan aktif kategoriler) marka/modelleri öneri olarak sunar; listede olmayan serbest yazılabilir. Katalog okuma yeni bir security definer RPC ile yapılır; stok tablolarının RLS'i değişmez.
10. **Bayiler:** yeni `device_dealers` listesi (ad zorunlu, telefon isteğe bağlı Ringo biçimi, not, aktif/pasif). Liste boş başlar; eski Cariler kopyalanmaz (canlıda Cariler zaten boş, kullanıcı 2026-12-08). Bayi silinmez, pasife alınır; pasif bayi yeni talepte seçilemez, eski taleplerde görünür.
11. **Düzenleme:** `waiting` talepte tüm alanlar düzenlenebilir. `arrived` ya da `cancelled` talep düzenlenmez. Yanlışlıkla "Geldi" denen talebi yalnız yönetici "Bekliyor"a geri alır (gerekçe zorunlu).
12. **Müşteri seçici (kullanıcı kararı 2026-12-08):** ad ile arama yalnız kullanıcının görebildiği müşterilerde (`auth_can_view_customer`; yönetici hepsi). Tam telefon numarasıyla (normalize, tam eşleşme) arama kiracının tüm müşterilerinde çalışır ve yalnız id, ad, telefon döner; karta erişim açmaz. `device_save_request` yeni talepte görme kontrolü yapmaz, müşterinin aynı kiracıda olduğunu doğrular. Ayrı RPC: `device_customer_lookup(q)`. Telefon araması ikinci numarada (`phone_alt`) da eşleşir (Şef kararı).
13. **Ringo müşterisine dokunulmaz:** talep işlemleri müşterinin aşamasını, arama durumunu, atamasını, deneme sayacını değiştirmez; `pipeline_events`'e yazılmaz.

### Şef kararları (kullanıcı itiraz edebilir)
- Talep olayları `audit_log`'a yazılmaz; kim/ne zaman sütunlarda tutulur (stok kalıbı).
- Stok tüm kiracılarda kalkar; kiracı başına anahtar yok (canlıda tek kiracı, stok ayrı ürün olarak satılmadı).
- "Geldi" penceresi talepte IMEI yoksa IMEI'yi orada ister. Bayi cihazı getirdiğinde arama IMEI, müşteri adı/telefonu ve modelle yapılır; IMEI'siz bekleyenler arama sonucunda "IMEI bekleniyor" etiketiyle çıkar.
- `waiting` talepte bayi sonradan pasife alındıysa talep mevcut bayiyle düzenlenebilir; yalnız başka bayiye geçerken pasif bayi seçilemez.
- Yenilikler pop-up'ına yeni not: "Stok yerine Cihaz talepleri".

## Veri modeli
RLS açık; okuma politikası `tenant_id = auth_tenant_id() and auth_unlocked()` (aktif üye). `authenticated`'a yalnız `select`, yazma yalnız RPC.

- `device_dealers`: id, tenant_id, name (kiracıda normalize benzersiz), phone, note, is_active, created_by, created_at, updated_by, updated_at.
- `device_requests`: id, tenant_id, customer_id (bileşik FK, set null), customer_name, customer_phone (kopya), operator, brand, model, imei, dealer_id (bileşik FK, restrict), requested_on, note, status (`waiting` | `arrived` | `cancelled`), arrived_on, arrived_by, arrived_at, cancel_reason, cancelled_by, cancelled_at, created_by, created_at, updated_by, updated_at. İndeksler: (tenant_id, status, requested_on), (tenant_id, customer_id), kısmi benzersiz (tenant_id, imei) where status <> 'cancelled' and imei is not null.
- `tenant_settings.device_delay_days int not null default 7 check (between 1 and 60)`.

## RPC'ler
Hepsi `security definer`, başta aktif + kilitsiz üye kontrolü (değilse `42501`), `revoke ... from public, anon` + `grant ... to authenticated`. Türkçe hata metni; sunucu action'ı ham metni göstermez.
- `device_save_dealer(p jsonb)`: ekle/düzenle/pasife al.
- `device_save_request(p jsonb)`: yeni ya da `waiting` talebi düzenle; müşterinin aynı kiracıda olduğu kontrolü (görme kontrolü yok, karar 12), kopya alanlar sunucuda doldurulur, IMEI doğrulama (`_stock_imei_valid` yeniden kullanılabilir).
- `device_mark_arrived(id, arrived_on, imei default null)`: talepte IMEI yoksa `imei` parametresi şart; IMEI kaydı ve geliş tek işlemde.
- `device_cancel_request(id, reason)`.
- `device_reopen_request(id, reason)`: yalnız yönetici, `arrived` → `waiting`.
- `device_catalog_suggest(q)`: marka/model önerisi (en çok 20).
- `device_overdue_count()`: Bugün sayacı için.
- Liste okuma RLS ile doğrudan tablodan ya da `device_list(filter, q, page)` RPC'si (gün sayısı ve geciken bayrağı hesaplı); seçim builder'ın.

## Ekranlar
Tasarım dili `tasarim/bugun.html`, marka rengi `--brand`, UI Türkçe, em dash yok. Masaüstü ve ≤760px mobil.
- **Menü:** "Stok" grubu ve öğesi kalkar; yerine herkese görünen **"Cihazlar"** (`/cihazlar`) "Günlük iş" grubuna girer. Mobil alt menüde Stok'un yerini alır (Bugün, Müşteriler, Mesajlar, Cihazlar, Diğer).
- **Cihaz talepleri** (`/cihazlar`): üstte arama (ad, telefon, IMEI, model), hap süzgeçleri: Bekleyen (varsayılan), Geciken (sayılı, uyarı renginde), Gelen, İptal, Tümü. Satır: müşteri, cihaz, IMEI (yoksa "IMEI bekleniyor"), bayi, operatör, talep tarihi, "N gündür bekliyor" (gecikende vurgulu). Satırda "Geldi" düğmesi. "Yeni talep" birincil düğme. Satıra tıklayınca ayrıntı/düzenleme paneli (masaüstü sağda, mobilde alt sayfa) ve iptal.
- **Yeni talep formu:** müşteri ara/seç, operatör hapları, marka/model önerili alan, IMEI, bayi seç ya da hızlı ekle, talep tarihi, not.
- **Bayiler:** `/cihazlar/bayiler` liste, ekle/düzenle, pasife al; bayiye tıklayınca o bayiden gelen/bekleyen talepler.
- **Bugün:** geciken > 0 ise "N cihaz gecikti" kartı/hapı, `/cihazlar?d=geciken`'e götürür. Herkese görünür.
- **Müşteri kartı:** Stok bloğu yerine "Cihaz talepleri" bloğu: o müşterinin talepleri (cihaz, IMEI, bayi, durum) ve "Cihaz talebi aç" (form müşteri seçili açılır). Kartı görebilen herkes görür.
- **Ayarlar:** yöneticiye "Geciken cihaz süresi (gün)".
- Eski `/stok/*` adresleri `/cihazlar`'a yönlenir.

## Canlıya alma
1. Tek ekleme yönlü migration: tablolar, RLS, RPC'ler, `device_delay_days`. `npx supabase db push --dry-run`, sonra push.
2. Arayüz: yeni ekranlar, menü değişikliği, stok arayüzünün kaldırılması (kod git geçmişinde kalır), yenilikler notu.
3. Kapı: pgTAP (yetki: çalışan yazabiliyor, anon hiçbir şey; tekillik; gecikme; çalışan stok tablolarını hâlâ okuyamıyor), Vitest, e2e (talep aç → IMEI ekle → Geldi; geciken sayacı; çalışan hesabıyla akış), lint, typecheck.
4. Yayın: `deploy/vps/derle.ps1` → `yayinla.ps1`; canlıda çalışan hesabıyla kontrol.

## Builder'a kalanlar
Liste okuma yolu (RLS mi RPC mi), sayfalama boyutu, bileşen yapısı, test verisinin kurgusal içeriği.
