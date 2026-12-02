# Stok kataloğu (başlangıç marka/model listesi)

Üretim tarihi: 2026-12-02. Veri dosyası: `docs/stok-katalog.json` (`generated`, `items[]`: `category`, `brand`, `model`, `year`, `popular`; belirsiz kalemlerde ek `check: true`).

## Yöntem

- Çıkış tarihleri, model adları ve Türkiye resmi satış durumu ağırlıklı olarak model bilgisinden derlendi; 2026 modelleri için web araması ile doğrulandı.
- Web ile doğrulananlar:
  - Samsung Galaxy S26 / S26+ / S26 Ultra ve S26 FE Türkiye'de satışta (DonanımHaber, Politikam, ShiftDelete, Teknoblog; Ekim 2026 zammı dahil).
  - Galaxy A57 5G ve A37 5G Türkiye'de 10 Nisan 2026'dan beri satışta (DonanımHaber, Teknoblog, Webtekno).
  - Redmi Note 15 serisi (Note 15, Pro, Pro 5G, Pro+ 5G) Ocak 2026'dan beri Türkiye'de; POCO X8 Pro Türkiye'de (Teknoblog, Tamindir, mi.com/tr).
  - Turkcell Pasaj kampanya sayfaları (iPhone 17 dahil 5G telefonlarda peşin fiyatına taksit, Galaxy S26 serisi kampanyası).
  - Pazar payı: Türkiye'de kullanım payı sıralaması Apple, Samsung, Xiaomi (Statcounter, haber derlemeleri: Webtekno, CNBC-e, Sözcü); küresel sevkiyat Apple, Samsung, Xiaomi (Counterpoint 2025).
- Bulunamayan: Türkiye'ye özel model bazlı satış sıralaması (Counterpoint/IDC/Canalys Türkiye model verisi açık değil). `popular` işareti bu yüzden marka payı (Apple, Samsung, Xiaomi önde) ve operatör/perakende kampanya yoğunluğu üzerinden yapılan yargıdır, ölçülmüş satış sırası değildir.
- Vodafone ve Türk Telekom cihaz kampanya sayfaları aramada çıkmadı; operatör tarafı Turkcell Pasaj ve genel haberlerle sınırlı kaldı.
- Operatör taksit kuralı notu: akıllı telefon sepetinde 20.000 TL üstü cihaz en fazla 3 taksit (Turkcell kampanya şartı, mevzuat).

## Yazım kuralları

- Marka alanı: Apple, Samsung, Xiaomi (Redmi/POCO modelde: "Redmi Note 13 Pro", "POCO X6 Pro"), Oppo, Realme, Honor, Huawei, vivo, TECNO, Infinix, General Mobile, Reeder, Google, OnePlus.
- Realme, Honor, Huawei, vivo, TECNO, Infinix, Amazfit modelleri marka önekiyle yazıldı ("Realme 12 Pro", "Honor 400 Lite") ki liste arama ve ayırt etmede anlaşılır olsun. Kullanıcı düzenleyebilir.
- Aksesuar `year` alanı genel kalemlerde `null`.

## Marka özeti

Telefon: 507 kalem (66 `popular`).

| Marka | Kalem | Kontrol | Not |
|---|---|---|---|
| Apple | 31 | 1 | iPhone 11'den 17 serisine tümü; iPhone 17e kontrol |
| Samsung | 104 | 15 | S, S FE, Note20, A, Z Fold/Flip tamam; M serisi TR'de sınırlı, kontrol |
| Xiaomi | 113 | 7 | Redmi, Redmi Note, POCO, Mi/Xiaomi sayısal seri; 2026 Xiaomi 17 / POCO F8 kontrol |
| Oppo | 47 | 8 | A ve Reno; Find sınırlı |
| Realme | 54 | 11 | C, sayısal, GT |
| Honor | 45 | 6 | X, sayısal, Magic |
| Huawei | 37 | 12 | 2022 sonrası nova/Y sınırlı; çoğu kontrol |
| vivo | 20 | 20 | TR'de dar dağıtım; hepsi kontrol |
| TECNO | 18 | 18 | hepsi kontrol |
| Infinix | 15 | 15 | hepsi kontrol |
| General Mobile | 7 | 7 | yerli marka; model adları kontrol |
| Reeder | 0 | | model adları doğrulanamadığı için listeden çıkarıldı; kullanıcı elle eklesin |
| Google | 7 | 7 | Türkiye'de resmi satış yok (gri ithalat); kontrol |
| OnePlus | 9 | 9 | TR'de yaygın değil; kontrol |

Tablet: 124 kalem (39 kontrol). Apple, Samsung (Tab S/A), Xiaomi/Redmi Pad, Lenovo, Huawei MatePad, Honor Pad, TCL, Realme Pad.
Saat: 119 kalem (20 kontrol). Apple Watch (Series 6 ve sonrası, SE, Ultra), Galaxy Watch/Fit, Huawei Watch/Band, Xiaomi/Redmi Watch ve Smart Band, Amazfit, Honor, Garmin.
Aksesuar: 48 kalem. AirPods, Galaxy Buds, Redmi Buds, JBL, Anker ve genel şarj/kablo/kılıf/cam/powerbank/kulaklık kartları.

Hedef aralıklarına göre: telefon aralığın (250-400) üstünde, tablet ve saat üst sınırda. Fazlalık yöneticinin silmesi için bırakıldı; gerekirse `check: true` olan telefonlar ilk içe aktarmadan çıkarılabilir (telefonda 136 adet).

## Belirsiz / kontrol gereken modeller

`check: true` işaretli toplam 195 kalem (telefon 136, tablet 39, saat 20). Gruplar:

- 2026 çıkışları, TR satışı henüz doğrulanmadı: iPhone 17e, Galaxy A27, Galaxy M17, Xiaomi 17 / 17 Ultra, POCO F8, POCO M8, Oppo Reno15 / Reno15 F, Honor 600, Magic8 serisi, Realme 16 Pro, iPad Air (M4).
- Resmi TR satışı sınırlı veya yok (gri ithalat): Google Pixel, OnePlus, Huawei 2022 sonrası bazı nova/Pura modelleri.
- TR'de dar dağıtım, model/adlandırma doğrulanmalı: vivo, TECNO, Infinix, General Mobile, Reeder, Samsung M serisi, TCL tabletler, Garmin saatler, Lenovo ve Honor bazı tabletler.
- Samsung Z Fold/Flip adları Samsung'un resmi biçimiyle yazıldı (Galaxy Z Fold7, Z Flip6; boşluksuz sürüm numarası). Galaxy S25 Edge TR satışı doğrulanmadı ama `check` olarak işaretlenmedi, kontrol önerilir.

## Sınırlamalar

- Fiyat ve stok verisi bilinçli olarak yok; yalnız ad/yıl.
- Yıllar çıkış yılıdır (TR satış yılı bir sonraki yıla kayabilir).
- Liste Ringo içe aktarma ekranında kullanıcı tarafından düzenlenecek varsayılandır; hata riski yönetilebilir düzeydedir.
