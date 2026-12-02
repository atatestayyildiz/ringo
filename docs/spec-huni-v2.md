# Huni v2, geciken randevular ve Bugün düzenlemeleri

Durum: TASLAK, kullanıcı onayı bekliyor. Onaydan önce kod yazılmaz.

## Neden
Dükkandaki gerçek akış: müşteri "Dükkana gelecek" ile huniye girer. Gelince çalışan "Geldi"ye taşımaz, doğrudan sorgusunu yapar ve sonucu işaretler:
- Bankalar/operatörler olumsuz: **Her yer olumsuz**, kapanır.
- Müşteri teklifi kabul etmedi: **Kabul etmedi**, kapanır.
- "Düşüneyim, uğrarım": **Düşünecek**, bekler.
- İstekli ve uygun: **İşlem tamam**, kapanır.

Ara adımlar (Geldi, Başvuru, Onaylandı) kullanılmıyor, kaldırılır.

## 1. Huni aşamaları
| Sıra | Anahtar | Etiket | Durum |
|---|---|---|---|
| 1 | `appointment` | Dükkana gelecek | açık |
| 2 | `rejected` | Her yer olumsuz | kapanır (`call_status='done'`) |
| 3 | `declined` (yeni) | Kabul etmedi | kapanır |
| 4 | `thinking` (yeni) | Düşünecek | açık, bekler |
| 5 | `completed` | İşlem tamam | kapanır |

- Yan (gizli) sütun kalmaz. Tüm 5 aşama ana panoda.
- Dönüşüm oranı satırı ("Bir öncekine göre %") kalkar: aşamalar artık sıralı değil, sonuç. Yerine her sütunda toplam içindeki pay gösterilir.
- Eski veri tek seferlik taşınır (yeni migration):
  - `visited`, `applied` → `thinking` (geldiği bilinen ama sonucu işaretlenmemiş kişiler)
  - `approved` → `completed`
  - `rejected` → anahtar aynı, etiket "Her yer olumsuz"
  - `not_interested` ikiye ayrılır (`pipeline_events` geçmişine bakılarak):
    - daha önce `appointment` olayı olan (huniden geçip dükkanda "hayır" diyen) → `declined`
    - huniye hiç girmemiş (telefonda "İlgilenmiyor" diyen) → huniden çıkar (`pipeline_stage = null`), arama geçmişinde sonuç durur.
  - Her taşıma `pipeline_events`'e yazılır (geri izlenebilir).
- Telefonda "İlgilenmiyor" sonucu artık huniye sokmaz; yalnız aramayı kapatır.
- Eski anahtarlar check kısıtında geçmiş kayıtlar için kalabilir, `set_pipeline_stage` yalnız yeni 5 anahtarı kabul eder.
- Aşama anahtarlarını kullanan her yer uyarlanır (taranacak: `visited|applied|approved|not_interested`): `musteri/shared.ts`, `CustomerFilters`, `huni/page.tsx` (`reached`), `bugun/*` (FocusCard, BugunView, model), raporlar ve rapor RPC'leri, yönetim etiketleri, push mesajları.
- **Meta geri bildirimi** (`src/lib/meta/feedback.ts`): aşamalar Meta'ya sinyal olarak gidiyor (Uygun / Dönüşüm / Kayıp). Yeni eşleme: `thinking` → Uygun, `completed` → Dönüşüm, `rejected` ve `declined` → Kayıp. Reklam optimizasyonu bu sinyale dayandığı için ayrıca test edilir.

## 2. Müşteriler listesi: "Müsaitken" filtresi
- Müşteriler listesine hızlı filtre: **Müsaitken** = `pipeline_stage='appointment'` ve `appointment_day is null` (günü belli olmayan, "müsait olunca gelecek" diyenler).
- URL parametresiyle çalışır (mevcut filtre yapısı), dışa aktarma aynı süzgeci taşır.

## 3. Geciken randevular havuza
- Kural: `pipeline_stage='appointment'` ve `appointment_day < bugün - 7 gün` olan müşteri:
  - huniden çıkar (`pipeline_stage = null`, randevu alanları temizlenir, `pipeline_events` kaydı),
  - aranacak listeye döner (dağıtım bir sonraki çalışmada alır), sahibi kalkar,
  - yeni sayaç `missed_appointments + 1` (arama turlarını, `pool_count`/`max_rounds`'u **tüketmez**),
  - dönüş nedeni ve zamanı işaretlenir (ör. `returned_reason = 'missed_appointment'`, `returned_at`). "Gecikenler" etiketi buna bakar; müşteri yeniden huniye girince veya arama kapanınca işaret temizlenir (bir kez kaçıran sonsuza kadar Gecikenler'de kalmaz).
- Günü belli olmayanlar (Müsaitken) bu kurala girmez.
- Birikmiş ~700 kişi: zamanlanmış iş günde en fazla **N** kişi taşır (en eski randevu önce). N mağaza ayarı, varsayılan 50. Yeni gecikenler de aynı kuyruktan, sıraya göre.
- Çalışma yeri: mevcut pg_cron (`run_scheduled_distribution` öncesi, günde bir kez). İş kuralı yalnız DB fonksiyonunda.
- Ayarlar ekranındaki kural özetine bir cümle: "Randevusundan 7 gün geçip gelmeyen müşteri yeniden aranacaklara döner."

## 4. Bugün: "Gecikenler" etiketi
- Bugünün sırası kartındaki kaynak filtrelerine **Gecikenler** eklenir: dönüş işareti `missed_appointment` olanlar.
- Kaynak önceliği (`model.ts` `originOf`): Gecikenler > Havuzdan dönenler > Yeni müşteriler.
- Satırda ayırt edici küçük hap: "Randevuya gelmedi" (havuzdan dönenler gibi, yeni form gibi değil).
- Sayaçlar mevcut "Yeni müşteriler / Havuzdan dönenler" yanına.

## 5. Bugün: "Tekrar aranacaklar" kart içi kaydırma
- Liste kart içinde sabit yükseklikte kayar (huni sütunlarıyla aynı yöntem, kartlar sıkışmaz). Ana sayfa uzamaz.

## Yayın
- Huni değişikliği veri taşıması içerdiği için bayrakla gizlenemez; herkes için aynı anda değişir. Vercel push'ta yayınlar, migration ayrı uygulanır; arada eski ekran yeni veriyi ya da yeni ekran eski DB'yi görmesin diye sıra:
  1. Migration A (yalnız ekleme): check kısıtı yeni anahtarları da kabul eder, `set_pipeline_stage` eski ve yeni anahtarların ikisini de kabul eder, yeni kolonlar.
  2. Yayın: ekran hem eski hem yeni anahtarları gösterebilir.
  3. Migration B: veri taşıma (mesai dışı, akşam).
  4. Yayın: eski anahtarlar ekrandan kalkar; `set_pipeline_stage` yalnız yeni anahtarları kabul eder.
- Deneme: yerelde kurgusal, canlıyla aynı biçimde veri. Canlıda yalnız **sayım** (isim/telefon yok): aşama başına adet, günü belli olmayan adet, 7 günden fazla gecikmiş adet, `not_interested` ayrımı adetleri. Bu sayılar N varsayılanını da belirler.
- 2 ve 5 bağımsız, küçük, geri alınabilir; hemen yayınlanabilir. 3 ve 4 huni taşımasından sonra.

## Test
- pgTAP: aşama geçişleri, eski anahtar reddi, veri taşıma sonucu, geciken kuralı (7 gün sınırı, günlük üst sınır, sayaç, Müsaitken hariç), RLS ve kiracı ayrımı.
- Vitest: filtre ve etiket mantığı. e2e: huni sürükle-bırak yeni aşamalarla, Müsaitken filtresi.
- Kurgusal ad/telefon.

## Açık
- N (günlük üst sınır) varsayılanı 50 uygun mu.
- Dönüşüm oranı satırının kalkması (istenmedi, öneri).
- Telefonda "İlgilenmiyor" sonucunun artık huniye sokmaması (istenmedi, öneri).
