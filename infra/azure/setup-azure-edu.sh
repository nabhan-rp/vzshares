#!/usr/bin/env bash
# ==============================================================================
# VZ Shares (shares.vz.gay) — Azure for Students ($100) Automated Provisioning
# Deploys scale-to-zero Consumption Container App (minReplicas: 0) via free GHCR,
# configures a $1/month Cost Budget Guardrail, and outputs Wrangler secret commands.
# ==============================================================================
set -euo pipefail

GITHUB_OWNER="${GITHUB_OWNER:-nabhan-rp}"
GITHUB_REPO="${GITHUB_REPO:-vzshares}"
IMAGE_TAG="${IMAGE_TAG:-latest}"

# Azure for Students (sys.regionrestriction) allowed regions:
# indonesiacentral (Jakarta, default), malaysiawest, eastasia, japaneast, indiasouthcentral
AZURE_LOCATION="${AZURE_LOCATION:-indonesiacentral}"
RESOURCE_GROUP="${RESOURCE_GROUP:-rg-vzshares-hybrid-id}"
ALERT_EMAIL="${ALERT_EMAIL:-}"
GHCR_TOKEN="${GHCR_TOKEN:-}"

case "${AZURE_LOCATION}" in
  indonesiacentral|malaysiawest|japaneast|eastasia|indiasouthcentral)
    ;;
  *)
    echo "Peringatan: Region '${AZURE_LOCATION}' tidak termasuk daftar putih Azure for Students (sys.regionrestriction)." >&2
    echo "Gunakan salah satu: indonesiacentral (disarankan), malaysiawest, eastasia, japaneast, atau indiasouthcentral." >&2
    exit 1
    ;;
esac

if ! command -v az >/dev/null 2>&1; then
  echo "Error: Azure CLI (az) tidak ditemukan. Instal terlebih dahulu: https://learn.microsoft.com/cli/azure/install-azure-cli" >&2
  exit 1
fi

echo "==> [1/6] Memverifikasi sesi login Azure (Region: ${AZURE_LOCATION})..."
SUBSCRIPTION_ID="$(az account show --query id -o tsv)"
SUBSCRIPTION_NAME="$(az account show --query name -o tsv)"
echo "    Langganan aktif: ${SUBSCRIPTION_NAME} (${SUBSCRIPTION_ID})"

echo "==> [2/6] Mendaftarkan resource provider Microsoft.App & Microsoft.OperationalInsights..."
az provider register --namespace Microsoft.App --wait >/dev/null
az provider register --namespace Microsoft.OperationalInsights --wait >/dev/null

echo "==> [3/6] Membuat Resource Group '${RESOURCE_GROUP}' di region '${AZURE_LOCATION}'..."
az group create --name "${RESOURCE_GROUP}" --location "${AZURE_LOCATION}" --output none

AZURE_FANOUT_WORKER_SECRET="${AZURE_FANOUT_WORKER_SECRET:-$(openssl rand -hex 32)}"
EXISTING_CONTAINER_ENV_ID="${EXISTING_CONTAINER_ENV_ID:-}"

if [[ -z "${EXISTING_CONTAINER_ENV_ID}" ]]; then
  EXISTING_CONTAINER_ENV_ID="$(az resource list \
    --resource-type "Microsoft.App/managedEnvironments" \
    --query "[?location=='${AZURE_LOCATION}'].id | [0]" \
    -o tsv 2>/dev/null || true)"
fi

if [[ -n "${EXISTING_CONTAINER_ENV_ID}" ]]; then
  echo "    Menggunakan Container Apps Environment yang sudah ada di '${AZURE_LOCATION}':"
  echo "    ${EXISTING_CONTAINER_ENV_ID}"
fi

echo "==> [4/6] Men-deploy Azure Container App 'vzshares-fanout' (Consumption · minReplicas: 0 · GHCR tanpa ACR)..."
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_OUTPUT="$(az deployment group create \
  --resource-group "${RESOURCE_GROUP}" \
  --template-file "${SCRIPT_DIR}/container-apps.bicep" \
  --parameters \
    location="${AZURE_LOCATION}" \
    githubOwner="${GITHUB_OWNER}" \
    githubRepo="${GITHUB_REPO}" \
    imageTag="${IMAGE_TAG}" \
    fanoutWorkerSecret="${AZURE_FANOUT_WORKER_SECRET}" \
    ghcrToken="${GHCR_TOKEN}" \
    existingContainerEnvId="${EXISTING_CONTAINER_ENV_ID}" \
  --query "properties.outputs" \
  -o json)"

FANOUT_URL="$(echo "${DEPLOY_OUTPUT}" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.fanoutWorkerUrl.value)")"

echo "==> [5/6] Memasang Azure Cost Management Budget Alert (\$1/bulan)..."
START_DATE="$(date -u +%Y-%m-01)"
END_DATE="$(date -u -d '+1 year' +%Y-%m-01 2>/dev/null || date -u -v+1y +%Y-%m-01)"
if [[ -n "${ALERT_EMAIL}" ]]; then
  az consumption budget create \
    --budget-name "vzshares-edu-1usd-guard" \
    --amount 1 \
    --category Cost \
    --time-grain Monthly \
    --start-date "${START_DATE}" \
    --end-date "${END_DATE}" \
    --resource-group "${RESOURCE_GROUP}" \
    --output none || echo "    (Info: Pasang Budget Alert \$1 manual di portal Cost Management jika CLI budget tidak tersedia di tenant Edu.)"
else
  echo "    Lewati budget CLI (set ALERT_EMAIL=you@vz.gay untuk mengaktifkan otomatis)."
fi

echo "==> [6/6] Selesai! Jalankan perintah berikut untuk menghubungkan Cloudflare Worker:"
cat <<EOF

# 1. Simpan URL & Secret Azure Container Apps ke Cloudflare Worker Secrets:
printf '%s' '${FANOUT_URL}' | wrangler secret put AZURE_FANOUT_WORKER_URL
wrangler secret put AZURE_FANOUT_WORKER_SECRET

# 2. Verifikasi kesehatan Azure Container App:
curl -fsS '${FANOUT_URL}/health' && echo " (vzshares-fanout OK)"

# Catatan:
# - wrangler.toml sudah memakai FANOUT_ROUTING_MODE = "auto_rotate_hybrid" (50:50 CF <-> Azure + Circuit Breaker).
# - Gunakan nilai AZURE_FANOUT_WORKER_SECRET yang sama seperti yang disuntikkan ke Azure Container Apps.
EOF
