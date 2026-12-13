# Panduan Hybrid Cloudflare + Azure Container Apps (`vzshares`) — Dokumentasi Internal Repo

> **PENTING**: Berkas ini adalah panduan operasional **internal repositori** dan tidak pernah dipublikasikan, ditautkan, atau diekspos ke UI web publik `shares.vz.gay`.

---

## 1. Pembagian Pagu & Beban Hybrid (`Cloudflare` ↔ `Azure`)

Ekosistem `vz.gay` berbagi kuota antar beberapa layanan (`convert.vz.gay`, `shares.vz.gay`, `vzforum`, `rtc.vz.gay`, dan `games.vz.gay`). `wrangler.toml` menjaga agar **VZ Shares** tidak menghabiskan kuota gratis akun Cloudflare maupun kredit Azure for Students ($100):

| Provider | Kuota Dasar Akun | Pagu Default VZ Shares | Soft-Cap Auto-Shift (`85%`) | Tujuan Utama |
| :--- | :--- | :--- | :--- | :--- |
| **Cloudflare Containers** | `22.500 vCPU-s` · `90.000 GiB-s` · `$0` R2 egress | **45%** (`HYBRID_CF_BUDGET_SHARE = "0.45"`) | `8.606 vCPU-s` | Fan-out paralel cepat dekat edge |
| **Azure Container Apps** | `180.000 vCPU-s` · `360.000 GiB-s` · `100 GiB` egress | **50%** (`HYBRID_AZURE_BUDGET_SHARE = "0.50"`) | `42.5 GiB` egress | Overflow & rotasi 50:50 beban arsip besar |

Mode perutean (`FANOUT_ROUTING_MODE` di `wrangler.toml`):
- `auto_rotate_hybrid` *(default)* — Round-robin 50:50 antara Cloudflare Container (`MirrorFanoutContainer`) & Azure Container Apps dengan Circuit Breaker (`FANOUT_CIRCUIT_COOLDOWN_SECONDS = "300"`).
- `cf_primary_azure_fallback` — Utamakan Cloudflare Containers, alihkan otomatis ke Azure saat beban padat atau circuit terbuka.
- `azure_primary_cf_fallback` — Utamakan Azure Container Apps, cadangkan ke Cloudflare Containers.
- `cf_only` / `azure_only` — Kunci penuh ke salah satu pool untuk debugging.

---

## 2. Aturan Anti-Bocor Kredit Azure for Students ($100)

1. **NOL Azure Container Registry (ACR)**: Gunakan GitHub Container Registry (`ghcr.io`) yang gratis alih-alih ACR Basic (~$5/bulan).
2. **Wajib `minReplicas: 0` di Consumption Plan**: `infra/azure/container-apps.bicep` memakai `Consumption` workload profile dengan `minReplicas: 0` sehingga biaya idle = `$0`.
3. **Region Policy `sys.regionrestriction`**: Gunakan **`indonesiacentral`** (Jakarta, ~5–15 ms ke user Indonesia & PoP Cloudflare Jakarta), atau opsi cadangan: `malaysiawest`, `eastasia`, `japaneast`, `indiasouthcentral`. Region `southeastasia` umumnya diblokir oleh kebijakan langganan Edu.
4. **R2 Zero-Egress ke Azure**: Tarikan input dari R2 (`TRANSIT_BUCKET`) ke Azure berbiaya `$0` egress dari sisi R2; hanya hasil respons balik yang memakan kuota egress Azure.
5. **Budget Alert $1/bulan**: Skrip `infra/azure/setup-azure-edu.sh` memasang budget alert `$1/bulan` pada Resource Group `rg-vzshares-hybrid-id`.

---

## 3. Langkah Provisioning Azure + Integrasi Cloudflare

### Langkah A — Build Image Container di GHCR
Dorong repositori ke branch `main` atau jalankan workflow `.github/workflows/deploy-hybrid-containers.yml` secara manual agar image tersedia di `ghcr.io/<owner>/vzshares-fanout:latest`.

### Langkah B — Provisioning Azure Container Apps via CLI
```bash
az login
chmod +x infra/azure/setup-azure-edu.sh infra/azure/script3.sh

GITHUB_OWNER="nabhan-rp" \
GITHUB_REPO="vzshares" \
AZURE_LOCATION="indonesiacentral" \
ALERT_EMAIL="admin@vz.gay" \
./infra/azure/setup-azure-edu.sh
```

### Langkah C — Bind URL & Secret ke Cloudflare Worker
Salin output perintah dari `setup-azure-edu.sh`:
```bash
wrangler secret put AZURE_FANOUT_WORKER_URL     # https://vzshares-fanout.<env>.indonesiacentral.azurecontainerapps.io
wrangler secret put AZURE_FANOUT_WORKER_SECRET  # Nilai yang sama dengan secret container Azure
```

### Langkah D — Pembaruan Rolling Image Tanpa Downtime (`script3.sh`)
Setelah ada commit baru pada container di GHCR:
```bash
GITHUB_OWNER="nabhan-rp" GITHUB_REPO="vzshares" ./infra/azure/script3.sh
```
Skrip otomatis mengambil hash commit terakhir via `api.github.com`, memperbarui revisi Azure Container App dengan `--min-replicas 0`, dan memverifikasi `/health`.
