# Ortak — Esnaf ve Küçük İşletmeler İçin Çevrimdışı Öncelikli Stok, POS, Veresiye ve Finans Yönetimi

> **Android APK İndir (`v1.0.0`):** [ortak-android-release-v1.0.0.zip (APK)](https://github.com/AhmetKanyilmaz/Ortak-Stok-Satis-Muhasebe/releases/download/v1.0.0/ortak-android-release-v1.0.0.zip) · [Sürüm Sayfası](https://github.com/AhmetKanyilmaz/Ortak-Stok-Satis-Muhasebe/releases/tag/v1.0.0)  
> İndirdiğiniz `.zip` arşivini açıp içindeki `ortak-android-release.apk` dosyasını Android cihazınıza doğrudan kurabilirsiniz.

**Ortak**; market, bakkal, büfe ve küçük perakende işletmeleri için geliştirilmiş, çevrimdışı öncelikli (offline-first) çalışan mobil stok, hızlı satış (POS), veresiye takibi, finans/raporlama ve yapay zekâ destekli iş asistanı (`Ortak Asistan`) uygulamasıdır.

İnternet bağlantısı kesildiğinde dahi yerel **SQLite** veritabanı ve **senkronizasyon kuyruğu (`sync_outbox`)** üzerinden tüm satış, stok ve veresiye işlemlerini kesintisiz sürdürür; bağlantı sağlandığında **Supabase Cloud (`eu-central-1`)** ile güvenli biçimde eşitlenir.

---

## Temel Özellikler

### Ürün ve Barkod Yönetimi
- **Kamera ile Hızlı Barkod Okuma:** `EAN-13`, `EAN-8`, `UPC-A`, `UPC-E` ve `Code-128` desteği, mükerrer okuma koruması, sesli geri bildirim ve manuel barkod girişi.
- **Başlangıç Stoğu ve Esnek KDV:** Yeni ürün eklerken isteğe bağlı başlangıç stoğu tanımlama, hazır KDV seçeneklerinin (`%0`, `%1`, `%10`, `%20`) yanında `0..100` arası özel KDV oranı desteği.
- **Kesin Finansal Matematik:** Kuruş tabanlı tamsayı (`BigInt`) ve 3 ondalıklı miktar (`MilliQuantity`) aritmetiği ile kayan nokta hatası olmadan **hareketli ağırlıklı ortalama maliyet** hesaplama.
- **Kritik ve Biten Stok Uyarıları:** Ana ekranda (`Panel`) stoğu `0` olan (**Tükendi**) ve asgari seviye altındaki (**Kritik**) ürünlerin öncelikli gösterimi ve tek dokunuşla stok girişi.

### Hızlı Satış (POS), Veresiye ve İade
- **Tek Elle Hızlı Satış:** Sepet açıkken ve kamera aktifken dahi erişilebilen yapışkan **Ödemeye Geç** çubuğu, anlık nakit para üstü hesabı, **Nakit**, **Kart** ve **Veresiye** ödeme seçenekleri.
- **Kalem Kalem Veresiye ve Tahsilat Takibi:** Veresiye satışlarda mevcut müşteri seçimi veya otomatik müşteri kartı oluşturma; müşteri detayında **satılan ürünlerin kalem kalem dökümü**, kısmi veya tam tahsilat kaydı ve anlık **Müşteri Alacakları** güncellemesi.
- **Değişmez Satış Kaydı ve İade:** Tamamlanmış satışlar silinmeden kısmi veya tam **İade Al** işlemi; stoğun otomatik geri artması, kâr/ciro ve müşteri bakiyesinin doğru güncellenmesi.
- **Finans, Kasa ve KDV Özeti:** Günlük, haftalık ve aylık dönem raporları, ödeme yöntemi dağılımı, net nakit kasa hareketleri ve iç yüzde yöntemiyle bilgilendirme amaçlı **KDV Özeti (Tahmini)** kartı.
- **Tedarikçi ve Mal Kabul:** Tedarikçi borç takibi, ürün-tedarikçi fiyat karşılaştırması, sipariş önerileri ve atomik mal kabul akışı.

### Çevrimdışı Senkronizasyon, Güvenlik ve Ortak Asistan
- **İdempotent Çevrimdışı Senkronizasyon:** Yerel SQLite üzerinde atomik `sync_outbox` kaydı ve sunucu tarafında `processed_operations` tablosu ile tekrarlı gönderimlerde çift kayıt oluşmasını engelleyen **idempotent** `apply_sync_operation` RPC mimarisi.
- **Çok Kiracılı Güvenlik (RLS):** Tüm Supabase tablolarında `ENABLE` ve `FORCE ROW LEVEL SECURITY` politikaları ile işletmeler arası tam veri izolasyonu.
- **Google ile Giriş (PKCE) ve İşletme Kurulumu:** E-posta/şifre girişine ek olarak `expo-web-browser` ve `expo-auth-session` tabanlı **Google ile Giriş (PKCE)** desteği; ilk kez giriş yapan Google kullanıcıları için tek adımlı **İşletmenizi Oluşturun** yönlendirmesi.
- **Ortak Asistan:** Yetkilendirilmiş, salt okunur deterministik iş analitiği araçlarıyla çalışan asistan. Sunucu veya Edge Function erişilemediğinde otomatik olarak yerel SQLite üzerinden dürüst etiketli (**Yerel Veri Özeti**) deterministik yanıt üretir.

---

## Teknoloji Yığını

- **Mobil Uygulama:** React Native, Expo (Expo Router), TypeScript, NativeWind, TanStack Query, Zustand, React Hook Form + Zod
- **Yerel Veritabanı:** `expo-sqlite` + Drizzle ORM (WAL modu ve başlangıç migration kapısı)
- **Arka Uç ve Bulut:** Supabase Cloud (`eu-central-1`), PostgreSQL + RLS, Supabase Auth (E-posta + Google OAuth PKCE), Supabase Edge Functions
- **Monorepo ve Kalite:** `pnpm` workspaces, Turborepo, ESLint, Jest, React Native Testing Library

---

## Kurulum ve Geliştirme

### Gereksinimler
- Node.js `>= 22.0.0`
- `pnpm >= 12.0.0`
- Android Studio / Android SDK (yerel Android derlemeleri için)

### Adımlar

1. **Bağımlılıkları yükleyin:**
   ```bash
   pnpm install
   ```

2. **Ortam değişkenlerini hazırlayın:**
   `apps/mobile/.env.example` dosyasını referans alarak yerel geliştirme için `apps/mobile/.env.local` dosyasını oluşturun:
   ```bash
   cp apps/mobile/.env.example apps/mobile/.env.local
   ```
   > **Güvenlik Notu:** `apps/mobile/.env.local` ve `apps/mobile/.env.production` dosyaları `.gitignore` kapsamındadır ve asla Git deposuna eklenmemelidir. İstemci tarafında yalnızca `EXPO_PUBLIC_SUPABASE_URL` ve `EXPO_PUBLIC_SUPABASE_ANON_KEY` (publishable/anon anahtar) kullanılır; `service_role` veya LLM API anahtarları mobil uygulamada tutulmaz.

3. **Doğrulama komutlarını çalıştırın:**
   ```bash
   pnpm typecheck
   pnpm lint
   pnpm test
   ```

4. **Mobil uygulamayı başlatın:**
   ```bash
   pnpm --filter mobile start
   ```

---

## Sürüm ve APK Notları

- Üretim derlemeleri, canlı Supabase Cloud (`eu-central-1`) ortamına bağlı bağımsız (standalone) Android APK olarak üretilir.
- `dist/` dizini altındaki `.apk` dosyaları `.gitignore` ile sürüm kontrolü dışında tutulur; APK dağıtımı **GitHub Releases** veya doğrudan cihaz kurulumu üzerinden yapılır.
- Uygulamadaki satış özetleri ve KDV hesaplamaları işletme içi bilgilendirme amaçlıdır; resmi mali fiş, e-fatura veya resmi KDV beyannamesi yerine geçmez.

---

## Uygulama İçi Ekran Görüntüleri

Gerçek ekran görüntüleri yakalandığında `docs/screenshots/` dizini altına aşağıdaki dosya adlarıyla eklenebilir:

| Ana Ekran (Panel) | Hızlı Satış (POS) | Müşteriler ve Veresiye | Ortak Asistan |
| :---: | :---: | :---: | :---: |
| ![Panel Ana Ekranı](docs/screenshots/panel.png) | ![Hızlı Satış POS Ekranı](docs/screenshots/pos-satis.png) | ![Müşteriler ve Veresiye Dökümü](docs/screenshots/veresiye.png) | ![Ortak Asistan Sohbet Ekranı](docs/screenshots/ortak-asistan.png) |
| *Günlük ciro, brüt kâr, net nakit kasa ve biten/kritik stok uyarıları* | *Barkod okutma, yapışkan ödeme çubuğu ve nakit/kart/veresiye tahsilat* | *Kalem kalem veresiye ürün dökümü ve kısmi/tam tahsilat* | *Deterministik iş özeti ve çevrimdışı yerel veri desteği* |
