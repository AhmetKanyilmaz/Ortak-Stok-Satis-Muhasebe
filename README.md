# Ortak — Esnaf ve Küçük İşletmeler İçin Çevrimdışı Öncelikli Stok, POS, Veresiye ve Finans Yönetimi

Esnaf ve küçük perakende işletmeleri için yerel **SQLite + `sync_outbox`** ile çevrimdışı öncelikli çalışan, **Supabase Cloud (`eu-central-1`)** ile senkronize olan mobil stok, hızlı satış (POS), veresiye defteri, finans/raporlama ve yapay zekâ destekli iş asistanı (`Ortak Asistan`) uygulaması.

## Güncel Android Sürümü (APK .zip İndirme)

- **Son Sürüm:** `v1.0.3` (`versionCode: 3`) — **Ortak** uygulama adı, **Ortak** logosu ve `ortak://auth/callback` Google OAuth derin bağlantı düzeltmeleri dahil
- **Sürüm Sayfası:** [GitHub Releases — Ortak v1.0.3](https://github.com/AhmetKanyilmaz/Ortak-Stok-Satis-Muhasebe/releases/tag/v1.0.3)
- **Doğrudan `.zip` İndirme:** [ortak-android-release-v1.0.3.zip](https://github.com/AhmetKanyilmaz/Ortak-Stok-Satis-Muhasebe/releases/download/v1.0.3/ortak-android-release-v1.0.3.zip)

### Kurulum Adımları
1. Yukarıdaki bağlantıdan `ortak-android-release-v1.0.3.zip` arşivini Android cihazınıza indirin.
2. Arşivi açarak içindeki `ortak-android-release.apk` dosyasını çıkarın.
3. Cihazınızda daha eski bir sürüm yüklüyse çakışma yaşamamak için önce eski uygulamayı kaldırın, ardından `ortak-android-release.apk` dosyasını açıp **Ortak** uygulamasını kurun.

> **Not:** `dist/` klasöründeki `.apk` ve `.zip` ikili (binary) dosyaları `.gitignore` ile sürüm kontrolü dışında tutulur; güncel kurulum paketleri yalnızca GitHub Releases üzerinden sunulur.

---

## Uygulama İçi Görseller ve Mockuplar

### 1. Stok ve İşletme Yönetimi
Ürün kataloğu, barkod ve SKU araması, kritik stok uyarıları ve aktif işletme menüsü üzerinden tüm modüllere tek noktadan erişim.

![Ortak — Stok ve İşletme Yönetimi](docs/screenshots/01-stok-ve-isletme.jpg)

### 2. Barkodla Hızlı Satış (POS)
Kamera ile `EAN-13`, `EAN-8`, `UPC-A`, `UPC-E` ve `Code-128` barkod okutma, manuel barkod girişi, sepet açıkken ve kamera aktifken dahi erişilebilen yapışkan **Ödemeye Geç** çubuğu.

![Ortak — Barkodla Hızlı Satış](docs/screenshots/07-barkod-hizli-satis.jpg)

### 3. Satış Yönetimi ve İade
Tamamlanan satışların değişmez geçmişi, ödeme yöntemi özeti ve ürün bazlı kısmi/tam **İade Al** işlemleri.

![Ortak — Satış Yönetimi ve İade](docs/screenshots/02-satis-yonetimi.jpg)

### 4. Finans, Kasa ve Raporlar
Günlük, haftalık ve aylık dönem cirosu, brüt kâr, ödeme yöntemi dağılımı, net nakit kasa takibi ve bilgilendirme amaçlı iç yüzde **KDV Özeti (Tahmini)** kartı.

![Ortak — Finans ve Raporlar](docs/screenshots/03-finans-ve-raporlar.jpg)

### 5. Tedarik Yönetimi ve Mal Kabul
Tedarikçi cari borç özeti, ürün-tedarikçi fiyat karşılaştırması, kritik stoktan otomatik sipariş önerileri ve atomik mal kabul akışı.

![Ortak — Tedarik Yönetimi](docs/screenshots/04-tedarik-yonetimi.jpg)

### 6. Müşteriler, Veresiye Defteri ve Ödeme Geçmişi
Müşteri bazlı veresiye bakiyeleri, kalem kalem satılan ürün dökümü, kısmi/tam tahsilat kayıtları ve ödeme geçmişi.

![Ortak — Cari Hesaplar ve Veresiye](docs/screenshots/05-cari-hesaplar.jpg)

### 7. Ortak Asistan (Yapay Zekâ İş Asistanı)
Yetkilendirilmiş deterministik iş analitiği araçlarıyla satış, ürün ve kârlılık sorularını Türkçe yanıtlayan asistan (`Test Modu` ve sunucu bağlantısı olmadığında yerel SQLite özeti desteği).

![Ortak — Ortak Asistan](docs/screenshots/06-ortak-asistan.jpg)

---

## Temel Özellikler ve Mimari

### Çevrimdışı Öncelikli Veri ve Finansal Doğruluk
- **Yerel SQLite + Drizzle ORM:** Tüm ürün, stok, satış, veresiye ve kasa işlemleri WAL modundaki yerel SQLite veritabanına yazılır; internet yokken dahi tam hızda çalışır.
- **İdempotent Senkronizasyon (`sync_outbox`):** Her yazma işlemi aynı yerel transaction içinde `sync_outbox` kuyruğuna eklenir. Sunucu tarafında `apply_sync_operation` RPC'si ve `processed_operations` tablosu ile tekrarlı gönderimlerde çift kayıt oluşması önlenir.
- **Kesin Kuruş Aritmetiği:** Fiyat ve maliyet hesaplarında kayan nokta (`float`) kullanılmaz; kuruş tabanlı tamsayı (`BigInt`) ve 3 ondalıklı miktar (`MilliQuantity`) ile hareketli ağırlıklı ortalama maliyet hesaplanır.
- **Esnek KDV ve Başlangıç Stoğu:** Yeni ürün eklerken başlangıç stoğu tanımlama, hazır KDV seçeneklerinin (`%0`, `%1`, `%10`, `%20`) yanında `0..100` arası özel KDV oranı desteği.

### Güvenlik, Kimlik Doğrulama ve Ortak Asistan
- **Çok Kiracılı İzolasyon (RLS):** Tüm Supabase Cloud (`eu-central-1`) tablolarında `ENABLE` ve `FORCE ROW LEVEL SECURITY` politikaları ile işletmeler arası tam veri izolasyonu sağlanır.
- **Google ile Giriş (PKCE):** E-posta/şifre girişine ek olarak `ortak://auth/callback` derin bağlantısı ile **Google OAuth PKCE** desteği sunar; ilk kez giriş yapan kullanıcıları tek adımlı **İşletmenizi Oluşturun** ekranına yönlendirir.
- **Ortak Asistan (`ai-assistant` Edge Function):** LLM'in ham finansal hesap yapmasına veya doğrudan SQL çalıştırmasına izin verilmez; tüm sayılar salt okunur deterministik RPC'lerden gelir. Sunucu erişilemezse yerel SQLite üzerinden dürüst etiketli (**Yerel Veri Özeti**) yanıt üretilir.

---

## Teknoloji Yığını

- **Mobil:** React Native, Expo (Expo Router), TypeScript, NativeWind, TanStack Query, Zustand, React Hook Form + Zod
- **Yerel Veritabanı:** `expo-sqlite`, Drizzle ORM
- **Bulut ve Arka Uç:** Supabase Cloud (`eu-central-1`), PostgreSQL + RLS, Supabase Auth (E-posta + Google OAuth PKCE), Supabase Edge Functions
- **Monorepo ve Kalite:** `pnpm` workspaces, Turborepo, ESLint, Jest, React Native Testing Library

---

## Kurulum ve Geliştirme (`apps/mobile`)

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
   `apps/mobile/.env.example` dosyasını şablon olarak kullanıp yerel geliştirme için `apps/mobile/.env.local` dosyasını oluşturun:
   ```bash
   cp apps/mobile/.env.example apps/mobile/.env.local
   ```
   > **Güvenlik Notu:** `.env.local` ve `.env.production` dosyaları `.gitignore` kapsamındadır; asla Git deposuna eklenmemelidir. Mobil istemcide yalnızca `EXPO_PUBLIC_SUPABASE_URL` ve `EXPO_PUBLIC_SUPABASE_ANON_KEY` bulunur; `service_role` veya LLM API anahtarları istemci koduna konmaz.

3. **Doğrulama komutlarını çalıştırın:**
   ```bash
   pnpm typecheck
   pnpm lint
   pnpm test
   ```

4. **Geliştirme sunucusunu başlatın:**
   ```bash
   pnpm --filter mobile start
   ```

> **Bilgilendirme:** Uygulamadaki satış özetleri ve KDV hesaplamaları işletme içi takip amaçlıdır; resmi mali fiş, e-fatura veya resmi KDV beyannamesi yerine geçmez.
