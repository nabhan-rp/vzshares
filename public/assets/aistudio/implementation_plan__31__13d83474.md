# Rencana Optimasi SEO & Edge Semantic SSR — VZ Convert (convert.vz.gay)

Mengatasi masalah `convert.vz.gay` yang belum naik di Google Search dan sering dikoreksi ke topik lain (*"convert vs gay"*), rencana ini menggabungkan **Edge Semantic SSR via Cloudflare `HTMLRewriter`**, penguatan **disambiguasi merek & kata kunci Indonesia** (merek VZ Convert, pasangan format populer, PDF Studio & OCR, serta Media Studio Lite), konversi kartu sosial **OpenGraph ke PNG raster 1200×630**, halaman direktori format yang dapat dirayapi bot, perluasan **sitemap.xml**, dan **Schema.org JSON-LD dinamis per rute**.

---

## User Review & Critical Decisions

> [!IMPORTANT] Seluruh keputusan inti di bawah mengikuti jawaban klarifikasi Anda dan siap dieksekusi tanpa mengubah kontrak Azure Container Apps ataupun tampilan visual antarmuka utama.

- **Rendering Bot & Crawler (Terkonfirmasi)**: Menggunakan **Cloudflare Worker `HTMLRewriter`** untuk menyuntikkan HTML semantik penuh (`<h1>`, deskripsi, daftar fitur, tautan direktori format `<a href="...">`, dan FAQ) langsung ke dalam `<div id="root">` pada respons awal `text/html`. Saat browser pengguna memuat skrip React, SPA langsung mengambil alih dan me-render aplikasi interaktif secara mulus.
- **Disambiguasi Merek & Strategi Kata Kunci (Terkonfirmasi)**: Menggabungkan identitas merek **"VZ Convert — Konverter File Online"** dengan klaster kata kunci bervolume tinggi di Indonesia:
  1. Konversi file online lintas format populer (`DOCX ke PDF`, `RAR ke ZIP`, `CDR ke SVG`, `DWG ke DXF`, `WEBM ke MP4`).
  2. **PDF Studio Lengkap & OCR 2-Mode** (Searchable PDF, Ekstrak Teks, PIN Anti-Copy, dan VZ Forms).
  3. **Media Studio Lite** (crop foto, upscale SVG, trim video, gelombang audio) dengan rujukan ekosistem ke studio penuh (`studio.vz.gay`, sedang dikembangkan).
- **Cakupan Programmatic SEO & Aset Sosial (Terkonfirmasi)**: Memperluas `sitemap.xml` secara dinamis ke ratusan pasangan konversi populer + rute kategori, menambahkan direktori HTML format (`/formats`), meningkatkan kartu `/api/og` menjadi **PNG raster 1200×630**, dan memperbarui JSON-LD secara dinamis per URL.
- **Catatan Eksternal Non-Kode (Google Search & Direktori Portal)**: Setelah deployment, disarankan mengirimkan ulang `https://convert.vz.gay/sitemap.xml` di Google Search Console dan memastikan entri direktori pada portal utama (`vz.gay`) ikut memakai angka **286 format** serta tautan jangkar deskriptif (*"VZ Convert — Konverter File Online & OCR"*).

---

## 1. Overview & Core Concept

- **Masalah Utama di Search Engine**:
  1. Aplikasi React murni mengirimkan `<div id="root"></div>` kosong saat di-fetch tanpa eksekusi JS penuh, membuat mesin pencari kekurangan konteks teks semantik di respons HTML awal dan menyamakan kueri *"convert vz gay"* dengan topik lain.
  2. Panjang `<title>` (68+ karakter) dan `<meta name="description">` (300+ karakter) saat ini melebihi batas ideal SERP (30–60 dan 120–160 karakter) sehingga mudah terpotong.
  3. Kartu OpenGraph saat ini bertipe SVG (`image/svg+xml`), yang sering ditolak oleh Google Discover, WhatsApp, Telegram, X, dan LinkedIn.
  4. Jumlah URL terprogram di sitemap dan tautan internal HTML awal masih terbatas.
- **Solusi Terpadu**: Menjadikan setiap URL publik pada `convert.vz.gay` menyajikan **dokumen HTML awal yang kaya makna, ringkas, ramah crawler, dan cepat diindeks**, sambil mempertahankan pengalaman SPA React yang instan untuk pengguna.

---

## 2. User Experience & SEO Architecture

### Alur Pengguna & Crawler

1. **Crawler / Googlebot / Pratinjau Tautan Sosial** meminta URL publik (`/`, `/formats`, `/formats/dokumen`, `/pdf-studio`, `/media-studio`, `/docx-ke-pdf`, `/rar-ke-zip`, `/cdr-ke-svg`, dll.).
2. **Cloudflare Edge (`HTMLRewriter`)** membaca rute, menyuntikkan `<title>` dan `<meta description>` dengan panjang optimal SERP, memperbarui canonical + `hreflang` (`id`, `en`, `x-default`), menyuntikkan `<script type="application/ld+json">` khusus rute tersebut, serta mengisi `<div id="root">` dengan HTML semantik terstruktur (navigasi kategori, `<h1>` unik, penjelasan layanan, tautan internal antar pasangan format, FAQ, dan footer legal).
3. **Browser Pengguna** menerima HTML lengkap pada milidetik pertama (membantu FCP & LCP), lalu React melakukan mount ke `#root` dan menghadirkan seluruh workspace interaktif. Jika pengguna mengakses `/formats` atau `/formats/<kategori>`, React SPA juga menampilkan panel Katalog Format / filter kategori yang relevan secara langsung.
4. **Rute Privat & Sementara** (`/s/:token`, `/jobs`, `/api/*`, `/api/auth/*`) tetap dilindungi `X-Robots-Tag: noindex, nofollow` dan tidak masuk ke sitemap.

### Standar Metadata & Disambiguasi Bahasa

- **Disambiguasi Eksplisit**: Memastikan seluruh judul, deskripsi, tag semantik, dan JSON-LD menegaskan konteks *"Konverter File Online, Dokumen, Media, PDF Studio & OCR"* serta entitas `PT Galeri Langkah Bahagia Yuwana (galbay)` / ekosistem `vz.gay`, sehingga sinyal semantik jauh mengungguli ambiguitas domain.
- **Disiplin Panjang SERP**:
  - `<title>` beranda: **~52–58 karakter** (contoh: `VZ Convert — Konverter File Online & OCR 286 Format`).
  - `<meta description>`: **~145–158 karakter** agar tampil utuh di hasil pencarian seluler maupun desktop.
  - Halaman studio & pasangan format memakai pola ringkas seperti `PDF Studio & OCR Searchable PDF Gratis — VZ Convert`, `Media Studio Lite: Crop, Vektor & Video — VZ Convert`, dan `Konversi DOCX ke PDF Gratis & Cepat — VZ Convert`.

---

## 3. Key Product Decisions & Trade-Offs

- **Keputusan 1 — Edge Semantic Injection (`HTMLRewriter`) vs Migrasi Framework SSR**:
  - *Pilihan*: Menyuntikkan HTML semantik di Cloudflare Worker melalui `HTMLRewriter` menggunakan modul TypeScript bersama yang juga dipakai oleh React SPA.
  - *Mengapa*: Memberi Googlebot & AI crawler HTML utuh ber-`<h1>`, tautan internal, dan JSON-LD per rute tanpa menulis ulang aplikasi React + Vite ke Next.js dan tanpa biaya server SSR tambahan.
  - *Alternatif yang Ditolak*: Migrasi total ke Next.js (risiko regresi tinggi pada WebAssembly lokal, PDF Studio, dan Cloudflare Container bindings) atau blok `<noscript>` saja (Googlebot modern mengabaikan `<noscript>` saat merender JS dan tidak membacanya sebagai konten utama).

- **Keputusan 2 — Raster PNG Encoder Murni di TypeScript untuk `/api/og`**:
  - *Pilihan*: Menghasilkan berkas **PNG raster 1200×630** murni di runtime Worker/Express (berbasis bitmap rendering & kompresi DEFLATE standar PNG tanpa ketergantungan biner native/`canvas` OS) sebagai default untuk `og:image` dan `twitter:image`, sambil mempertahankan SVG opsional jika diminta eksplisit.
  - *Mengapa*: Kompatibel 100% di Cloudflare Workers Paid maupun dev server Node.js tanpa library WASM berat, serta diterima oleh WhatsApp, Telegram, X, LinkedIn, Slack, dan Google.
  - *Alternatif yang Ditolak*: Mengandalkan `image/svg+xml` saja (banyak scraper chat dan search tidak menampilkan gambar SVG) atau menambah binary Chromium/Resvg (membengkakkan ukuran bundle Worker di atas batas Cloudflare).

- **Keputusan 3 — Sitemap Terprogram & Direktori `/formats` yang Dapat Dirayapi**:
  - *Pilihan*: Menambah rute direktori `/formats` dan `/formats/<kategori>` serta menghasilkan `sitemap.xml` secara dinamis dari seluruh matriks 12 kategori dan kombinasi konversi paling dicari (~200–300 URL unik dengan tanggal terbaru).
  - *Mengapa*: Memberi Google jalur crawl berjenjang (`/` → `/formats` → `/formats/<kategori>` → `/<asal>-ke-<tujuan>`) sehingga halaman pasangan format mudah ditemukan dan mendapat otoritas internal.

---

## 4. Technical Architecture & Data Strategy

### Arsitektur Edge SEO & Pipeline Crawler

```
┌─────────────────────────────────────────────────────────────────────────┐
│ Crawler / Social Scraper / Browser                                      │
└───────────────┬──────────────────────────┬──────────────────────────────┘
                │ GET HTML Route           │ GET /api/og | /sitemap.xml
                ▼                          ▼
┌───────────────────────────────┐  ┌──────────────────────────────────────┐
│ Cloudflare Worker Fetch       │  │ Shared SEO & Raster Asset Generator  │
│  ├─ Resolve Route SEO & Lang  │  │  ├─ 1200x630 PNG Raster OG Card      │
│  ├─ Enforce noindex on /s/*   │  │  ├─ Dynamic Sitemap (~250+ URLs)     │
│  └─ HTMLRewriter Pipeline     │  │  └─ llms.txt / robots.txt / humans   │
│      ├─ <title> & <meta> SERP │  └──────────────────────────────────────┘
│      ├─ hreflang & canonical  │
│      ├─ Route-aware JSON-LD   │
│      └─ <div id="root"> SSR   │  (<h1>, deskripsi, link matrix, FAQ)
└───────────────┬───────────────┘
                │ Hydrate in Browser
                ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ React 19 + Vite SPA                                                     │
│  ├─ Mount ke #root (gantikan SSR shell mulus saat interaktif)           │
│  ├─ Sinkronisasi route /, /formats, /pdf-studio, /media-studio, /...-ke-│
│  └─ Update document.title & meta canonical saat navigasi client-side    │
└─────────────────────────────────────────────────────────────────────────┘
```

### Pemetaan Komponen & Pembaruan Terintegrasi

- **Resolver Metadata & Matriks SEO**:
  - Menyetel batas panjang optimal `<title>` dan `<meta description>` untuk beranda, 12 kategori di `/formats/:kategori`, `/pdf-studio`, `/media-studio` (dengan keterangan integrasi ekosistem `studio.vz.gay`), `/vz-package`, `/api-docs`, `/changelog`, `/legal`, serta ratusan rute `/<asal>-ke-<tujuan>`.
  - Menambahkan metadata `keywords`, `canonicalPath`, `hreflang` (`id`, `en`, `x-default`), `breadcrumb`, serta daftar `faq` khusus per rute.
- **Generator HTML Semantik & JSON-LD per Rute**:
  - Fungsi pembangun HTML awal menyusun header brand, ringkasan layanan, keunggulan fitur utama (286 format, PDF Studio + OCR, Media Studio Lite, auto-hapus 1–3 jam), daftar tautan internal ke kategori dan pasangan konversi populer, serta blok FAQ terstruktur — tetap patuh kebijakan UI bersih tanpa membocorkan detail teknis server/internal.
  - Fungsi pembangun JSON-LD merakit `@graph` kontekstual (`Organization` + `WebSite` + `WebApplication` dengan `knowsAbout` + `BreadcrumbList` + `FAQPage` + `CollectionPage`/`HowTo` sesuai halaman aktif).
- **Generator OG PNG 1200×630**:
  - Endpoint `/api/og` mendukung output `image/png` (default untuk crawler/social cards) dengan tipe header dan dimensi tepat (`1200×630`), menampilkan tipografi blok jelas untuk judul VZ Convert, pasangan format (`DOCX → PDF`), atau nama studio aktif.
- **Sinkronisasi Worker, Express Dev Server & SPA Router**:
  - Kedua server (`server.ts` lokal dan Cloudflare Worker produksi) menggunakan modul SEO bersama yang sama agar hasil inspeksi lokal dengan Playwright/cURL identik dengan produksi.
  - SPA React menambahkan dukungan navigasi `/formats` dan `/formats/<kategori>` sehingga pengunjung yang masuk dari hasil pencarian langsung melihat kategori format yang tepat siap dipakai di dropzone.
  - Pengujian unit (`node:test`) akan memvalidasi panjang karakter title/description, integritas bitmap PNG header/CRC pada `/api/og`, kelengkapan URL unik pada `sitemap.xml`, validitas JSON-LD per rute, serta sanitasi XSS pada keluaran HTMLRewriter.
