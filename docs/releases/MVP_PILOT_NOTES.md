# Barkod MVP — Pilot Sürüm Notları

**Sürüm:** `v1.0.0-pilot` (Fast-Track MVP)  
**Tarih:** 2026-12-16  
**Platform:** Android (`dist/barkod-mvp-android.apk`)  
**APK Boyutu:** 133,8 MB (`140.304.419` bayt)  
**SHA-256:** `435A9DF262D4F103482971DFC05FCA25F8D61997A70F2033FE138C4E9AEFBF99`

---

## 1. MVP Kapsamı (Tamamlanan Modüller)

- **Kimlik Doğrulama ve Çoklu Kiracı İzolasyonu (Auth & Multi-Tenant RLS):**
  - E-posta/şifre ile kayıt ve giriş, `expo-secure-store` ile oturum saklama, atomik işletme oluşturma (`create_organization_with_owner`), işletme seçimi/geçişi ve tüm sunucu tablolarında `FORCE ROW LEVEL SECURITY`.
- **Ürünler ve Kamera Barkod Tarama:**
  - Kategori yönetimi, tam sayı kuruş fiyatlandırma, KDV oranları (`%0`, `%1`, `%10`, `%20`), ölçü birimleri, `expo-camera` ile EAN-13 / EAN-8 / UPC-A / UPC-E / Code-128 tarama, tekrar-tarama engeli, manuel barkod girişi ve bilinmeyen barkoddan doğrudan yeni ürün oluşturma.
- **Stok ve Hareketli Ağırlıklı Ortalama Maliyet:**
  - Stok giriş/çıkış/düzeltme/sayım işlemleri, append-only `stock_movements` defteri, kritik stok uyarıları ve `BigInt` tabanlı hareketli ağırlıklı ortalama maliyet hesaplaması.
- **Atomik Çevrimdışı POS ve İade:**
  - Barkod veya arama ile hızlı sepet, satır/sepet indirimi, Nakit (para üstü hesaplamalı) / Kart / Veresiye ödeme, tek yerel SQLite transaction içinde satış + stok düşümü + outbox kaydı, geçmiş satış görüntüleme ve kısmi/tam iade (`sale_return`).
- **Tedarikçiler ve Mal Kabul:**
  - Tedarikçi kartları, ürün–tedarikçi fiyat eşleştirmesi, satın alma siparişleri, kritik stoktan otomatik sipariş önerileri, tedarikçi fiyat karşılaştırması, atomik mal kabul (`stock_in` + maliyet güncellemesi + borç artışı) ve tedarikçi ödemeleri.
- **Idempotent Outbox Senkronizasyonu:**
  - Çevrimdışı işlemler için kalıcı `sync_outbox`, çökme kurtarma (`processing → pending`), üstel geri çekilme (exponential backoff), sunucu tarafı `processed_operations` idempotency defteri (`apply_sync_operation`), senkronizasyon durum bandı ve manuel yeniden deneme kuyruğu.
- **Finans, Kasa, Müşteriler (Veresiye) ve Raporlar:**
  - Günlük/haftalık/aylık satış ve kârlılık raporları (satış anındaki `unit_cost_snapshot_minor` ile değişmez brüt kâr), işletme gelir/gider kayıtları, nakit kasa net bakiyesi, müşteri veresiye kartları ve kısmi/tam tahsilat takibi, canlı `Panel` özeti.
- **AI İş Asistanı (Deterministik Araçlı):**
  - Doğal Türkçe sorularını yalnızca yetkili, salt-okunur ve kiracı-izole analitik RPC'lere yönlendiren sağlayıcıdan bağımsız Edge Function geçidi (`gemini`, `openai`, `deepseek`, `openrouter`, `groq`, `mock`).

---

## 2. Doğrulanan Kalite Metrikleri

- **Expo Doctor:** `20/20 checks passed. No issues detected!`
- **Typecheck (`pnpm typecheck`):** 0 hata (PASS)
- **Lint (`pnpm lint`):** 0 hata, 0 uyarı (PASS)
- **Otomatik Testler (`pnpm test`):** **19 test suite, 61/61 test** geçti (finansal bütünlük, SQLite migration `0000`..`0004`, offline sync idempotency/backoff, canlı yerel Supabase RLS izolasyonu, tedarikçi mal kabul, AI analitik RPC'leri).
- **Android Release APK Smoke Testi:** Metro bundler olmadan `emulator-5554` (`Pixel` AVD) üzerinde `dist/barkod-mvp-android.apk` kuruldu, başlangıç SQLite migration'ları (`0000`..`0004`) tamamlandı ve Türkçe `Giriş Yap` ekranı çökme/RedBox olmadan açıldı.

---

## 3. Bilinen Sınırlamalar ve Açık Maddeler

1. **Canlı LLM API Anahtarı Bağlı Değil:** Üretim/yerel ortamda henüz gerçek bir harici `AI_API_KEY` yapılandırılmamıştır. AI İş Asistanı şu an gerçek SQL/RPC işletme verilerini okuyarak `mock` / test modunda deterministik Türkçe özet üretir ve arayüzde bunu açıkça *"Test Modu (Canlı LLM bağlı değil)"* etiketiyle gösterir.
2. **Fiziksel Android Cihaz Testi Bekliyor:** Tüm emülatör smoke testleri geçmiştir; ancak USB üzerinden bağlı fiziksel bir Android cihazda kamera barkod tarama ve saha testi henüz yapılmamıştır (`dist/barkod-mvp-android.apk` ile kullanıcı tarafından test edilecektir).
3. **Yasal Mali Fiş / KVKK Notu:** Uygulamadaki satış özeti yasal **mali fiş** veya **e-Fatura / e-Arşiv** belgesi değildir; Türkiye KVKK ve mali mevzuat uyumluluk doğrulaması ticari yayın öncesinde ayrıca tamamlanacaktır.
4. **Yerel Supabase Bağlantı Adresi:** Mevcut `dist/barkod-mvp-android.apk` dosyası geliştirme ortamındaki yerel Supabase adresine (`http://10.0.2.2:56321` / `127.0.0.1:56321`) göre derlenmiştir. Gerçek cihazda bulut veya yerel ağ (LAN) sunucusuyla test etmek için `apps/mobile/.env.local` içindeki `EXPO_PUBLIC_SUPABASE_URL` ve `EXPO_PUBLIC_SUPABASE_ANON_KEY` değerlerinin güncellenip APK'nın yeniden derlenmesi gerekir.
5. **MVP Sonrasına Ertelenen Özellikler:** e-Fatura/e-Arşiv entegrasyonu, Bluetooth termal fiş yazıcı desteği, iOS sürümü ve ücretli abonelik/ödeme altyapısı MVP kapsamı dışındadır ve sonraki fazlara ertelenmiştir.
