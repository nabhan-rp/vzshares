#!/usr/bin/env bash
# ==============================================================================
# VZ Shares (shares.vz.gay) — Azure Container Apps Rolling Revision Updater
# Mengambil commit terbaru GitHub via api.github.com (atau local git SHA),
# memperbarui container image ghcr.io dengan revision suffix unik & minReplicas=0,
# lalu memverifikasi endpoint /health Container App.
# ==============================================================================
set -euo pipefail

GITHUB_OWNER="${GITHUB_OWNER:-nabhan-rp}"
GITHUB_REPO="${GITHUB_REPO:-vzshares}"
GITHUB_BRANCH="${GITHUB_BRANCH:-main}"
IMAGE_TAG="${IMAGE_TAG:-auto}"
RESOURCE_GROUP="${RESOURCE_GROUP:-rg-vzshares-hybrid-jp}"
APP_NAME="${APP_NAME:-vzshares-fanout}"
REV_SUFFIX="${REV_SUFFIX:-}"

if ! command -v az >/dev/null 2>&1; then
  echo "Error: Azure CLI (az) tidak ditemukan." >&2
  exit 1
fi

sanitize_revision_suffix() {
  local raw="$1"
  raw="$(printf '%s' "${raw}" | tr '[:upper:]' '[:lower:]' | sed 's/[^a-z0-9-]/-/g; s/^-*//; s/-*$//')"
  printf '%.20s' "${raw}"
}

detect_latest_github_commit() {
  local sha=""
  local msg=""
  local api_url="https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/commits/${GITHUB_BRANCH}"

  if command -v curl >/dev/null 2>&1; then
    local json
    json="$(curl -fsSL --max-time 10 -H "Accept: application/vnd.github+json" "${api_url}" 2>/dev/null || true)"
    if [[ -n "${json}" ]] && command -v node >/dev/null 2>&1; then
      read -r sha msg < <(
        printf '%s' "${json}" | node -e 'const fs = require("fs"); try { const d = JSON.parse(fs.readFileSync(0, "utf8")); console.log(`${String(d.sha||"").slice(0,40)} ${String(d.commit?.message||"").split(/\r?\n/)[0].slice(0,72)}`); } catch {}' 2>/dev/null || true
      )
    elif [[ -n "${json}" ]]; then
      sha="$(printf '%s' "${json}" | sed -n 's/.*"sha"[[:space:]]*:[[:space:]]*"\([0-9a-fA-F]\{7,40\}\)".*/\1/p' | head -n1)"
    fi
  fi

  if [[ -z "${sha}" ]] && command -v git >/dev/null 2>&1 && git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    sha="$(git rev-parse HEAD 2>/dev/null || true)"
    msg="(deteksi dari git lokal)"
  fi

  printf '%s|%s' "${sha}" "${msg}"
}

resolve_ghcr_digest() {
  local repo_path="$1"
  local tag="$2"
  if ! command -v curl >/dev/null 2>&1; then
    return 0
  fi
  local token_json token digest
  token_json="$(curl -fsSL --max-time 10 "https://ghcr.io/token?service=ghcr.io&scope=repository:${repo_path}:pull" 2>/dev/null || true)"
  token="$(printf '%s' "${token_json}" | sed -n 's/.*"token"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n1)"
  if [[ -z "${token}" ]]; then
    return 0
  fi
  digest="$(curl -fsSI --max-time 10 \
    -H "Authorization: Bearer ${token}" \
    -H "Accept: application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.v2+json" \
    "https://ghcr.io/v2/${repo_path}/manifests/${tag}" 2>/dev/null \
    | tr -d '\r' | awk 'tolower($1)=="docker-content-digest:" {print $2; exit}')"
  printf '%s' "${digest}"
}

echo "==> [1/3] Memverifikasi sesi Azure CLI & mendeteksi commit terbaru GitHub..."
SUB_INFO="$(az account show --query "{name:name, id:id}" -o tsv)"
GH_INFO="$(detect_latest_github_commit)"
LATEST_SHA="${GH_INFO%%|*}"
LATEST_MSG="${GH_INFO#*|}"
UTC_STAMP="$(date -u +%y%m%d%H%M%S)"

if [[ -n "${LATEST_SHA}" ]]; then
  SHA7="${LATEST_SHA:0:7}"
  echo "    GitHub (${GITHUB_OWNER}/${GITHUB_REPO}@${GITHUB_BRANCH}) : ${LATEST_SHA}"
  [[ -n "${LATEST_MSG}" ]] && echo "    Commit  : ${LATEST_MSG}"
else
  SHA7="auto"
  echo "    GitHub API tidak terjangkau; fallback ke suffix waktu UTC."
fi

REPO_PATH="${GITHUB_OWNER,,}/${GITHUB_REPO,,}-fanout"
IMAGE_BASE="ghcr.io/${REPO_PATH}"
IMAGE_REF=""

if [[ "${IMAGE_TAG}" == "auto" || "${IMAGE_TAG}" == "latest" ]]; then
  # Azure Express Container Apps Environment sering menyimpan cache tag mutable :latest.
  # Prioritaskan tag commit SHA immutable (jika tersedia di GHCR) atau digest @sha256 dari :latest.
  if [[ -n "${LATEST_SHA}" ]]; then
    SHA_DIGEST="$(resolve_ghcr_digest "${REPO_PATH}" "${LATEST_SHA}")"
    if [[ -n "${SHA_DIGEST}" ]]; then
      IMAGE_REF="${IMAGE_BASE}:${LATEST_SHA}"
      IMAGE_TAG="${LATEST_SHA}"
    fi
  fi
  if [[ -z "${IMAGE_REF}" ]]; then
    LATEST_DIGEST="$(resolve_ghcr_digest "${REPO_PATH}" "latest")"
    if [[ -n "${LATEST_DIGEST}" ]]; then
      IMAGE_REF="${IMAGE_BASE}@${LATEST_DIGEST}"
      IMAGE_TAG="${LATEST_DIGEST}"
    else
      IMAGE_REF="${IMAGE_BASE}:latest"
      IMAGE_TAG="latest"
    fi
  fi
else
  IMAGE_REF="${IMAGE_BASE}:${IMAGE_TAG}"
fi

if [[ "${IMAGE_TAG}" =~ ^[0-9a-fA-F]{7,40}$ ]]; then
  SHA7="${IMAGE_TAG:0:7}"
fi

if [[ -z "${REV_SUFFIX}" ]]; then
  REV_SUFFIX="$(sanitize_revision_suffix "r${UTC_STAMP}-${SHA7}")"
else
  REV_SUFFIX="$(sanitize_revision_suffix "${REV_SUFFIX}")"
fi

echo "    Langganan      : ${SUB_INFO}"
echo "    Resource Group : ${RESOURCE_GROUP}"
echo "    Image Ref      : ${IMAGE_REF}"
echo "    Rollout Marker : ${REV_SUFFIX}"

echo "==> [2/3] Memperbarui Azure Container App '${APP_NAME}'..."
# Gunakan image ref immutable (SHA/digest) + env var ROLLOUT_REV (bukan --revision-suffix)
# agar kompatibel penuh dengan Azure Express Container Apps Environment & tidak memakai cache :latest.
az containerapp update \
  --name "${APP_NAME}" \
  --resource-group "${RESOURCE_GROUP}" \
  --image "${IMAGE_REF}" \
  --set-env-vars "ROLLOUT_REV=${REV_SUFFIX}" \
  --min-replicas 0 \
  --output table

echo "==> [3/3] Memverifikasi revisi aktif & endpoint /health..."
FQDN="$(az containerapp show --name "${APP_NAME}" --resource-group "${RESOURCE_GROUP}" --query "properties.configuration.ingress.fqdn" -o tsv)"
LATEST_REV="$(az containerapp show --name "${APP_NAME}" --resource-group "${RESOURCE_GROUP}" --query "properties.latestRevisionName" -o tsv)"
RUNNING_IMAGE="$(az containerapp show --name "${APP_NAME}" --resource-group "${RESOURCE_GROUP}" --query "properties.template.containers[0].image" -o tsv)"

echo "=== ${APP_NAME} (rev: ${LATEST_REV}) ==="
echo "    Image : ${RUNNING_IMAGE}"
echo "    URL   : https://${FQDN}/health"

if command -v curl >/dev/null 2>&1; then
  sleep 3
  if curl -fsS --max-time 60 "https://${FQDN}/health"; then
    echo ""
  else
    echo "    Peringatan: cold-start /health timeout, coba curl ulang beberapa detik lagi."
  fi
fi

echo "Selesai! Azure Container App '${APP_NAME}' diperbarui ke ${IMAGE_REF} (marker: ${REV_SUFFIX})."
