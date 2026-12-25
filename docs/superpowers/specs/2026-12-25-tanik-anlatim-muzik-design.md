# Tarih Tanığı: sesli anlatım ve arka plan müziği anahtarları

Durum: kullanıcı 2026-12-25'te onayladı.

## Amaç
Kullanıcı Tarih Tanığı videolarında sesli anlatımı açıp kapatmak ve arka planda müzik olup olmayacağını seçmek istiyor. Bugün videolarda yalnız ortam sesi var; senaryoda okunacak metin yok.

## Davranış
- İki ayrı anahtar: "Sesli anlatım" ve "Arka plan müziği". Yeni videoda ikisi de kapalı gelir (bugünkü tarz korunur). Alanı olmayan eski videolar kapalı sayılır.
- Anlatım açıkken ses kaynağı (varsayılan ücretsiz Edge, istenirse ElevenLabs) ve dil başına ses seçilir.
- Anahtarlar, sesler ve sahne cümleleri videonun sayfasında da değişir. Bu değişiklik resim ve klip ürettirmez; yalnız ses hazırlanır ve video yeniden birleştirilir.
- Claude her sahneye tr ve en birer cümle yazar (yaklaşık 5 sn). Anlatım kapalı başlayan ya da eski videoda, ilk açılışta cümleler mevcut sahnelerden yazılır.
- Sahne süresi klibin süresidir, konuşma onu değiştirmez. Sığmayan cümle önce Claude'a kısalttırılır, sonra gerekirse hafif hızlandırılır; cümle yarıda kesilmez.
- Müzik sakin, belgesel havasında; bilgisayarda kodla üretilir, ücretsizdir. Konuşma sırasında müzik ve ortam sesi kısılır.
- Ortam sesi her durumda kalır. Altyazı eklenmez.

## Yaklaşımlar
1. **Seçilen:** aynı ses listesi ve seslendirme altyapısı, Tarih Tanığı'nın kendi karışımı. Cümle 6 saniyelik sahneye sığdırılır.
2. Gerçekçi Video'nun ses düzenini aynen bağlamak: daha kısa iş, ama orada sahne süresini konuşma belirler; 6 saniyelik klip donar ya da kesilir.

## Kapsam dışı
Altyazı, müzik türü seçimi, ses düzeyi ayarı, dışarıdan müzik yükleme.

## Yapana kalan
Sözcük sınırı, hızlandırma üst sınırı, müzik ve kısma düzeyleri: gerçek seslerle ölçülüp seçilir.
