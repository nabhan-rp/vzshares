# Panduan Deploy Internal VZ Shares (`shares.vz.gay`) ke Ekosistem Cloudflare & Azure

> **CATATAN KEAMANAN INTERNAL**: Berkas panduan ini bersifat **khusus operator/repositori pribadi** dan **tidak pernah** ditampilkan, ditautkan, atau diindeks pada situs web publik `shares.vz.gay`.

---

## 1. Prasyarat Infrastruktur

- Akun Cloudflare dengan zona domain `vz.gay` aktif dan Workers Paid / Containers aktif.
- Node.js `>= 22`, npm / bun, serta Wrangler CLI terbaru (`npx wrangler --version`).
- (Opsional Hybrid Overflow) Langganan **Azure for Students** / Azure CLI (`az login`) — lihat bagian 6 serta `docs/HYBRID_CLOUDFLARE_AZURE_GUIDE.md`.
- Client OIDC resmi terdaftar di `accounts.vz.gay` (`VZACCOUNTS_CLIENT_ID="vzshares"`, Callback URL: `https://shares.vz.gay/api/auth/callback`).

---

## 2. Provisioning Binding Cloudflare (`wrangler.toml`)

### A. Cloudflare D1 (`DB`)
```bash
npx wrangler d1 create vzshares_db
```
Salin `database_id` ke `wrangler.toml` pada blok `[[d1_databases]]`, lalu jalankan migrasi skema awal:
```bash
npx wrangler d1 execute vzshares_db --remote --file=cloudflare/schema.sql
```
Jika ada berkas tambahan di `cloudflare/migrations/`, jalankan:
```bash
npx wrangler d1 migrations apply vzshares_db --remote
```

### B. Cloudflare KV (`SHARE_CACHE`)
Digunakan untuk auto-failover redirect cache, rate limit, JWKS issuer cache, serta single-use OIDC `state` anti-replay:
```bash
npx wrangler kv namespace create SHARE_CACHE
```
Salin `id` namespace ke `wrangler.toml` pada blok `[[kv_namespaces]]`.

### C. Cloudflare R2 (`TRANSIT_BUCKET`)
Bucket transit sementara hanya dipakai bila unggahan >40 MiB perlu fan-out non-CORS melalui server. Objek otomatis langsung dihapus begitu fan-out selesai, dengan failsafe cron `*/15 * * * *` yang menghapus seluruh objek >30 menit (`TRANSIT_RETENTION_SECONDS = "1800"`):
```bash
npx wrangler r2 bucket create vzshares-transit
```
*(Disarankan juga memasang R2 Lifecycle Rule tambahan pada prefix `transit/` berumur 1 hari sebagai jaring pengaman tingkat bucket bila cron tertunda.)*

### D. Cloudflare Queues (`SHARES_FANOUT_QUEUE` & `LINK_CHECK_QUEUE`)
```bash
npx wrangler queues create vz-shares-fanout
npx wrangler queues create vz-shares-link-checks
```

### E. Service Bindings Cross-Worker Ekosistem VZ
`WORKER_SELF_REFERENCE -> vzshares`, `VZACCOUNTS -> vzaccounts`, `VZDESK_SERVICE -> vzdesk`, dan `VZLIBRARY_SERVICE -> vzlibrary` aktif di `wrangler.toml` untuk komunikasi internal lintas-Worker tanpa egress (dengan autentikasi `INTERNAL_RPC_SECRET` melalui header `X-VZ-Internal-Secret` sesuai standar `vzaccounts`). Khusus **VZ Files (`files.vz.gay`)** berjalan di **Cloudflare Pages** (bukan Worker), sehingga selalu diakses langsung via `VZFILES_BASE_URL = "https://files.vz.gay"`.

---

## 3. Konfigurasi Secrets Produksi (`wrangler secret put`)

**JANGAN PERNAH** menaruh nilai secret di `wrangler.toml` atau kode sumber. Setel semua secret produksi lewat CLI Wrangler:

```bash
# 1. Secret signing cookie & enkripsi vault kredensial (wajib >= 32 byte acak)
openssl rand -hex 32 | npx wrangler secret put SESSION_SECRET
openssl rand -hex 32 | npx wrangler secret put VAULT_ENCRYPTION_KEY

# 2. OIDC Client Secret dari https://accounts.vz.gay (mengaktifkan strict OIDC & menonaktifkan sandbox)
npx wrangler secret put VZACCOUNTS_CLIENT_SECRET

# 3. Kunci autentikasi Cron & RPC internal ekosistem VZ (wajib sama dengan INTERNAL_RPC_SECRET di vzaccounts)
openssl rand -hex 32 | npx wrangler secret put CRON_SECRET
npx wrangler secret put INTERNAL_RPC_SECRET
```

---

## 4. Build & Deploy dengan OpenNext Cloudflare (`npm run cf:build`)

```bash
# 1. Pasang dependensi & validasi build/lint
npm ci
npm run lint

# 2. Build bundel Cloudflare Worker melalui OpenNext Cloudflare
npm run cf:build

# 3. Deploy Worker, Assets, Queues, Durable Objects, Containers & Cron ke Cloudflare
npx wrangler deploy
```

Verifikasi paska-deploy pada domain produksi:
1. `https://share.vz.gay/` -> harus memberi HTTP `301` ke `https://shares.vz.gay/`.
2. `https://shares.vz.gay/api/auth/workspace` -> di produksi harus mengembalikan HTTP `403` (mode sandbox terkunci total).
3. `https://shares.vz.gay/api/og?type=brand` -> harus mengembalikan gambar `image/png` (`1200x630`).
4. `https://shares.vz.gay/llms.txt`, `/llms-full.txt`, `/llvm.txt`, `/llvm-full.txt` -> HTTP `200` `text/plain; charset=utf-8`.
5. `https://shares.vz.gay/sitemap.xml` & `/robots.txt` -> terisi penuh tanpa URL `/s/*` atau `/api/*`.
6. Cron Trigger `*/15 * * * *` -> uji `POST /api/cron/check-links` dengan header `Authorization: Bearer <CRON_SECRET>`.

---

## 5. Penyiapan Hybrid Azure Container Apps (Opsional · Bebas Biaya Idle)

Lihat rincian lengkap di `docs/HYBRID_CLOUDFLARE_AZURE_GUIDE.md`. Ringkasannya:
```bash
chmod +x infra/azure/setup-azure-edu.sh infra/azure/script3.sh
GITHUB_OWNER="nabhan-rp" GITHUB_REPO="vzshares" AZURE_LOCATION="indonesiacentral" ./infra/azure/setup-azure-edu.sh
```
Lalu masukkan `AZURE_FANOUT_WORKER_URL` dan `AZURE_FANOUT_WORKER_SECRET` via `wrangler secret put`.
