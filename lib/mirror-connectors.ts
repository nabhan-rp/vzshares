import { randomUUID } from 'node:crypto';
import { HOST_MAP } from './hosts-registry';
import {
  classifyHttpStatus,
  validateSafePublicUrl,
  type MirrorEntry,
} from './shares-core';

export interface FanoutUploadInput {
  fileBuffer: Buffer;
  fileName: string;
  mimeType: string;
  hostIds: string[];
  userApiKeys?: Record<string, string>;
}

export interface HostUploadOutcome {
  hostId: string;
  hostName: string;
  ok: boolean;
  mirror?: MirrorEntry;
  error?: string;
}

const UPLOAD_TIMEOUT_MS = 45_000;
const PROBE_TIMEOUT_MS = 6_500;
const USER_AGENT = 'VZShares-LinkChecker/1.0 (+https://shares.vz.gay)';

function toZeroCopyBytes(fileBuffer: Buffer): Uint8Array<ArrayBuffer> {
  return new Uint8Array(
    fileBuffer.buffer as ArrayBuffer,
    fileBuffer.byteOffset,
    fileBuffer.byteLength
  );
}

async function uploadToSingleHost(
  hostId: string,
  fileBytes: Uint8Array<ArrayBuffer>,
  sharedBlob: Blob,
  fileName: string,
  mimeType: string,
  apiKey?: string
): Promise<HostUploadOutcome> {
  const host = HOST_MAP[hostId];
  const hostName = host?.name ?? hostId;
  const domain = host?.domain ?? hostId;
  const retention = host?.retention ?? '30 hari';
  const startedAt = Date.now();

  const makeBlob = () => sharedBlob;

  try {
    let uploadedUrl: string | null = null;

    if (hostId === 'vzfiles') {
      // VZ Files (files.vz.gay) runs on Cloudflare Pages (Pages Functions), so always call via HTTPS
      const baseUrl = (process.env.VZFILES_BASE_URL || 'https://files.vz.gay').replace(/\/+$/, '');
      const headers: Record<string, string> = {
        'Content-Type': mimeType || 'application/octet-stream',
        'x-file-name': encodeURIComponent(fileName),
      };
      if (apiKey) headers['x-user-hash'] = apiKey;

      const res = await fetch(`${baseUrl}/api/viking/legacy-upload`, {
        method: 'POST',
        headers,
        body: fileBytes,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });

      const data = (await res.json().catch(() => null)) as {
        url?: string;
        hash?: string;
        data?: { url?: string };
        error?: string;
      } | null;

      if (res.ok && (data?.url || data?.data?.url)) {
        uploadedUrl = data.url || data.data?.url || null;
      } else if (res.ok && data?.hash) {
        uploadedUrl = `${baseUrl}/?f=${encodeURIComponent(data.hash)}`;
      } else {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
    } else if (hostId === 'catbox') {
      const form = new FormData();
      form.append('reqtype', 'fileupload');
      if (apiKey) form.append('userhash', apiKey);
      form.append('fileToUpload', makeBlob(), fileName);
      const res = await fetch('https://catbox.moe/user/api.php', {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const text = (await res.text()).trim();
      if (res.ok && text.startsWith('http')) {
        uploadedUrl = text;
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else if (hostId === 'litterbox') {
      const form = new FormData();
      form.append('reqtype', 'fileupload');
      form.append('time', '72h');
      form.append('fileToUpload', makeBlob(), fileName);
      const res = await fetch('https://litterbox.catbox.moe/resources/internals/api.php', {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const text = (await res.text()).trim();
      if (res.ok && text.startsWith('http')) {
        uploadedUrl = text;
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else if (hostId === 'tmpfiles') {
      const form = new FormData();
      form.append('file', makeBlob(), fileName);
      const res = await fetch('https://tmpfiles.org/api/v1/upload', {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const data = (await res.json()) as { data?: { url?: string } };
      if (res.ok && data?.data?.url) {
        uploadedUrl = data.data.url;
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else if (hostId === 'uguu') {
      const form = new FormData();
      form.append('files[]', makeBlob(), fileName);
      const res = await fetch('https://uguu.se/upload', {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const data = (await res.json()) as { files?: Array<{ url?: string }> };
      if (res.ok && data?.files?.[0]?.url) {
        uploadedUrl = data.files[0].url;
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else if (hostId === 'quax') {
      const form = new FormData();
      form.append('files[]', makeBlob(), fileName);
      const res = await fetch('https://qu.ax/upload.php', {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const data = (await res.json()) as { files?: Array<{ url?: string }> };
      if (res.ok && data?.files?.[0]?.url) {
        uploadedUrl = data.files[0].url;
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else if (hostId === 'tempsh') {
      const form = new FormData();
      form.append('file', makeBlob(), fileName);
      const res = await fetch('https://temp.sh/upload', {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const text = (await res.text()).trim();
      if (res.ok && text.startsWith('http')) {
        uploadedUrl = text;
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else if (hostId === 'x0at') {
      const form = new FormData();
      form.append('file', makeBlob(), fileName);
      const res = await fetch('https://x0.at/', {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const text = (await res.text()).trim();
      if (res.ok && text.startsWith('http')) {
        uploadedUrl = text;
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else if (hostId === '0x0st') {
      const form = new FormData();
      form.append('file', makeBlob(), fileName);
      const res = await fetch('https://0x0.st', {
        method: 'POST',
        body: form,
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const text = (await res.text()).trim();
      if (res.ok && text.startsWith('http')) {
        uploadedUrl = text;
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else if (hostId === 'pomflainla') {
      const form = new FormData();
      form.append('files[]', makeBlob(), fileName);
      const res = await fetch('https://pomf.lain.la/upload.php', {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const data = (await res.json()) as { files?: Array<{ url?: string }> };
      if (res.ok && data?.files?.[0]?.url) {
        uploadedUrl = data.files[0].url;
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else if (hostId === 'fileditch') {
      const form = new FormData();
      form.append('files[]', makeBlob(), fileName);
      const res = await fetch('https://up1.fileditch.com/upload.php', {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const data = (await res.json()) as { files?: Array<{ url?: string }> };
      if (res.ok && data?.files?.[0]?.url) {
        uploadedUrl = data.files[0].url;
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else if (hostId === 'oshiat') {
      const form = new FormData();
      form.append('f', makeBlob(), fileName);
      form.append('expire', '120');
      const res = await fetch('https://oshi.at/', {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const text = (await res.text()).trim();
      const urlMatch = text.match(/https?:\/\/oshi\.at\/[^\s]+/i);
      if (res.ok && urlMatch?.[0]) {
        uploadedUrl = urlMatch[0];
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else if (hostId === 'uguuaishiteiru') {
      const form = new FormData();
      form.append('files[]', makeBlob(), fileName);
      const res = await fetch('https://uguu.aishiteiru.moe/upload.php', {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const data = (await res.json()) as { files?: Array<{ url?: string }> };
      if (res.ok && data?.files?.[0]?.url) {
        uploadedUrl = data.files[0].url;
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else if (hostId === 'gofile') {
      const serverRes = await fetch('https://api.gofile.io/servers', {
        signal: AbortSignal.timeout(6_000),
      });
      const serverJson = (await serverRes.json()) as {
        status?: string;
        data?: { servers?: Array<{ name?: string }> };
      };
      const serverName = serverJson?.data?.servers?.[0]?.name || 'store1';
      const form = new FormData();
      form.append('file', makeBlob(), fileName);
      const headers: Record<string, string> = {};
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      const upRes = await fetch(`https://${serverName}.gofile.io/contents/uploadfile`, {
        method: 'POST',
        headers,
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const upJson = (await upRes.json()) as { data?: { downloadPage?: string } };
      if (upRes.ok && upJson?.data?.downloadPage) {
        uploadedUrl = upJson.data.downloadPage;
      } else {
        throw new Error(`HTTP ${upRes.status}`);
      }
    } else if (hostId === 'pixeldrain') {
      const headers: Record<string, string> = {};
      if (apiKey) {
        headers.Authorization = `Basic ${Buffer.from(`:${apiKey}`).toString('base64')}`;
      }
      const res = await fetch(`https://pixeldrain.com/api/file/${encodeURIComponent(fileName)}`, {
        method: 'PUT',
        headers,
        body: fileBytes,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const data = (await res.json()) as { id?: string; message?: string };
      if (res.ok && data?.id) {
        uploadedUrl = `https://pixeldrain.com/u/${data.id}`;
      } else {
        throw new Error(data?.message || `HTTP ${res.status}`);
      }
    } else if (hostId === 'vikingfile') {
      const srvRes = await fetch('https://vikingfile.com/api/get-server', {
        signal: AbortSignal.timeout(6_000),
      });
      const srvJson = (await srvRes.json()) as { server?: string };
      if (!srvRes.ok || !srvJson.server) {
        throw new Error(`HTTP ${srvRes.status}`);
      }
      const safeSrv = validateSafePublicUrl(srvJson.server);
      if (!safeSrv.valid || !safeSrv.normalizedUrl) {
        throw new Error('Server unggah tidak valid');
      }
      const form = new FormData();
      form.append('file', makeBlob(), fileName);
      if (apiKey) form.append('user', apiKey);
      const upRes = await fetch(safeSrv.normalizedUrl, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const upJson = (await upRes.json()) as { url?: string };
      if (upRes.ok && upJson?.url) {
        uploadedUrl = upJson.url;
      } else {
        throw new Error(`HTTP ${upRes.status}`);
      }
    } else if (hostId === 'buzzheavier') {
      const headers: Record<string, string> = {};
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      const res = await fetch(`https://w.buzzheavier.com/${encodeURIComponent(fileName)}`, {
        method: 'PUT',
        headers,
        body: fileBytes,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const data = (await res.json()) as { data?: { id?: string } };
      if (res.ok && data?.data?.id) {
        uploadedUrl = `https://buzzheavier.com/${data.data.id}`;
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else if (hostId === 'filebin') {
      const binId = `vzs-${randomUUID().slice(0, 10)}`;
      const res = await fetch(`https://filebin.net/${binId}/${encodeURIComponent(fileName)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: fileBytes,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      if (res.ok) {
        uploadedUrl = `https://filebin.net/${binId}/${encodeURIComponent(fileName)}`;
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else if (hostId === 'bashuploadcom') {
      const res = await fetch(`https://bashupload.com/${encodeURIComponent(fileName)}`, {
        method: 'PUT',
        body: fileBytes,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const text = await res.text();
      const match = text.match(/https:\/\/bashupload\.com\/[^\s]+/i);
      if (res.ok && match?.[0]) {
        uploadedUrl = match[0];
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else if (hostId === 'kitc') {
      const form = new FormData();
      form.append('file', makeBlob(), fileName);
      const res = await fetch('https://ki.tc/file/u/', {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const data = (await res.json()) as { file?: { download_page?: string } };
      if (res.ok && data?.file?.download_page) {
        uploadedUrl = data.file.download_page;
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else if (hostId === 'curlby') {
      const form = new FormData();
      form.append('file_3', makeBlob(), fileName);
      const res = await fetch('https://curl.by/', {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const text = await res.text();
      const match = text.match(/https:\/\/curl\.by\/\S+/i);
      if (res.ok && match?.[0]) {
        uploadedUrl = match[0];
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else if (hostId === 'tempfilesninja') {
      const res = await fetch(
        `https://tempfiles.ninja/api/upload?filename=${encodeURIComponent(fileName)}`,
        {
          method: 'POST',
          body: fileBytes,
          signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
        }
      );
      const data = (await res.json()) as { download_url?: string };
      if (res.ok && data?.download_url) {
        uploadedUrl = data.download_url;
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else if (hostId === 'cvsh') {
      const res = await fetch(`https://c-v.sh/${encodeURIComponent(fileName)}`, {
        method: 'PUT',
        body: fileBytes,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const text = (await res.text()).trim();
      const match = text.match(/https?:\/\/c-v\.sh\/\S+/i);
      if (res.ok && (match?.[0] || text.startsWith('http'))) {
        uploadedUrl = match?.[0] || text;
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else if (hostId === 'nopastenet') {
      const res = await fetch('https://nopaste.net/', {
        method: 'PUT',
        body: fileBytes,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const text = (await res.text()).trim();
      const match = text.match(/https?:\/\/nopaste\.net\/\S+/i);
      if (res.ok && (match?.[0] || text.startsWith('http'))) {
        uploadedUrl = match?.[0] || text;
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else if (hostId === 'ups3kai') {
      const form = new FormData();
      form.append('file', makeBlob(), fileName);
      const res = await fetch('https://up.s3k.ai/upload', {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const data = (await res.json()) as { url?: string };
      if (res.ok && data?.url) {
        uploadedUrl = data.url;
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else if (hostId === 'upm1rai') {
      const form = new FormData();
      form.append('uploadType', '0');
      form.append('file', makeBlob(), fileName);
      const res = await fetch('https://up.m1r.ai/upload', {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const data = (await res.json()) as { url?: string };
      if (res.ok && data?.url) {
        uploadedUrl = data.url;
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else if (hostId === 'imoutokawaiisu') {
      const form = new FormData();
      form.append('files[]', makeBlob(), fileName);
      const res = await fetch('https://imouto.kawaii.su/api/upload', {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const data = (await res.json()) as { files?: Array<{ url?: string }> };
      if (res.ok && data?.files?.[0]?.url) {
        uploadedUrl = data.files[0].url;
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else if (hostId === 'downloadgg') {
      const form = new FormData();
      form.append('file[]', makeBlob(), fileName);
      const res = await fetch('https://download.gg/server/upload5555.php', {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const text = (await res.text()).trim();
      if (res.ok && text && !text.includes('<html')) {
        uploadedUrl = text.startsWith('http')
          ? text
          : `https://download.gg/file-${text.replace('&', '_')}`;
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else if (hostId === 'up2share') {
      const form = new FormData();
      form.append('file', makeBlob(), fileName);
      const headers: Record<string, string> = {};
      if (apiKey) headers['X-Api-Key'] = apiKey;
      const res = await fetch('https://up2sha.re/upload', {
        method: 'POST',
        headers,
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const data = (await res.json()) as { result?: { public_url?: string } };
      if (res.ok && data?.result?.public_url) {
        uploadedUrl = data.result.public_url;
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else if (hostId === '1fichiercom') {
      const headers: Record<string, string> = {};
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      const srvRes = await fetch('https://api.1fichier.com/v1/upload/get_upload_server.cgi', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: '{}',
        signal: AbortSignal.timeout(6_000),
      });
      const srvJson = (await srvRes.json()) as { url?: string; id?: string };
      if (!srvRes.ok || !srvJson?.url || !srvJson?.id) {
        throw new Error(`HTTP ${srvRes.status}`);
      }
      const uploadTarget = `https://${srvJson.url}/upload.cgi?id=${encodeURIComponent(srvJson.id)}`;
      const safeTarget = validateSafePublicUrl(uploadTarget);
      if (!safeTarget.valid || !safeTarget.normalizedUrl) {
        throw new Error('Server unggah 1fichier tidak valid');
      }
      const form = new FormData();
      form.append('file[]', makeBlob(), fileName);
      const upRes = await fetch(safeTarget.normalizedUrl, {
        method: 'POST',
        headers,
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const upText = await upRes.text();
      const match = upText.match(/https:\/\/1fichier\.com\/\?[A-Za-z0-9]+/i);
      if (upRes.ok && match?.[0]) {
        uploadedUrl = match[0];
      } else {
        throw new Error(`HTTP ${upRes.status}`);
      }
    } else if (hostId === 'krakenfilescom') {
      const headers: Record<string, string> = {};
      if (apiKey) headers['X-AUTH-TOKEN'] = apiKey;
      const srvRes = await fetch('https://krakenfiles.com/api/server/available', {
        headers,
        signal: AbortSignal.timeout(6_000),
      });
      const srvJson = (await srvRes.json()) as {
        data?: { url?: string; serverAccessToken?: string };
      };
      const targetUrl = srvJson?.data?.url;
      if (!srvRes.ok || !targetUrl) {
        throw new Error(`HTTP ${srvRes.status}`);
      }
      const safeTarget = validateSafePublicUrl(targetUrl);
      if (!safeTarget.valid || !safeTarget.normalizedUrl) {
        throw new Error('Server unggah KrakenFiles tidak valid');
      }
      const form = new FormData();
      if (srvJson.data?.serverAccessToken) {
        form.append('serverAccessToken', srvJson.data.serverAccessToken);
      }
      form.append('file', makeBlob(), fileName);
      const upRes = await fetch(safeTarget.normalizedUrl, {
        method: 'POST',
        headers,
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const upJson = (await upRes.json()) as { data?: { url?: string } };
      if (upRes.ok && upJson?.data?.url) {
        uploadedUrl = upJson.data.url;
      } else {
        throw new Error(`HTTP ${upRes.status}`);
      }
    } else if (hostId === 'tommoteam') {
      const form = new FormData();
      form.append('files[]', makeBlob(), fileName);
      const res = await fetch('https://tommo.team/upload.php', {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const data = (await res.json()) as { files?: Array<{ url?: string }> };
      if (res.ok && data?.files?.[0]?.url) {
        uploadedUrl = data.files[0].url;
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else if (hostId === 'uploadlurkmorecom') {
      const form = new FormData();
      form.append('files[]', makeBlob(), fileName);
      const res = await fetch('https://upload.lurkmore.com/upload.php', {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      const data = (await res.json()) as { files?: Array<{ url?: string }> };
      if (res.ok && data?.files?.[0]?.url) {
        uploadedUrl = data.files[0].url;
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else if (hostId === 'filetmpcom') {
      const idRes = await fetch(`https://filetmp.com/upload/genid?_=${Date.now()}`, {
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
        signal: AbortSignal.timeout(6_000),
      });
      const idJson = (await idRes.json()) as { id?: string };
      if (!idRes.ok || !idJson?.id) {
        throw new Error(`HTTP ${idRes.status}`);
      }
      const form = new FormData();
      form.append('file', makeBlob(), fileName);
      form.append('id', idJson.id);
      const upRes = await fetch('https://filetmp.com/upload', {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      if (upRes.ok) {
        uploadedUrl = `https://filetmp.com/${encodeURIComponent(idJson.id)}`;
      } else {
        throw new Error(`HTTP ${upRes.status}`);
      }
    } else {
      return {
        hostId,
        hostName,
        ok: false,
        error: host?.apiMode === 'required'
          ? 'Memerlukan kunci API atau tautan manual pada host ini'
          : 'Gunakan mode tautan manual untuk mendaftarkan mirror dari host ini',
      };
    }

    if (!uploadedUrl) {
      throw new Error('Endpoint tidak mengembalikan tautan unduhan');
    }

    const validated = validateSafePublicUrl(uploadedUrl);
    if (!validated.valid || !validated.normalizedUrl) {
      throw new Error('Tautan yang dikembalikan host tidak lolos validasi keamanan');
    }

    const latencyMs = Date.now() - startedAt;
    const nowIso = new Date().toISOString();

    return {
      hostId,
      hostName,
      ok: true,
      mirror: {
        id: `m-${randomUUID().slice(0, 8)}`,
        hostId,
        hostName,
        domain,
        url: validated.normalizedUrl,
        status: 'alive',
        httpStatus: 200,
        latencyMs,
        lastCheckedAt: nowIso,
        retention,
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal menghubungi endpoint mirror';
    return {
      hostId,
      hostName,
      ok: false,
      error: msg,
    };
  }
}

export async function fanoutUploadToMirrors(input: FanoutUploadInput): Promise<HostUploadOutcome[]> {
  const uniqueHosts = Array.from(new Set(input.hostIds)).slice(0, 20);
  if (uniqueHosts.length === 0) return [];

  const fileBytes = toZeroCopyBytes(input.fileBuffer);
  const sharedBlob = new Blob([fileBytes], {
    type: input.mimeType || 'application/octet-stream',
  });

  // Memory-safe concurrency ceiling for 128 MB Cloudflare Workers:
  // <= 4 MiB -> 4 parallel; <= 12 MiB -> 2 parallel; > 12 MiB -> sequential (1 at a time)
  const sizeBytes = fileBytes.byteLength;
  const concurrency =
    sizeBytes <= 4 * 1024 * 1024 ? 4 : sizeBytes <= 12 * 1024 * 1024 ? 2 : 1;

  const results: HostUploadOutcome[] = new Array(uniqueHosts.length);
  let cursor = 0;

  const workers = Array.from({ length: Math.min(concurrency, uniqueHosts.length) }, async () => {
    while (true) {
      const idx = cursor;
      cursor += 1;
      if (idx >= uniqueHosts.length) break;
      const hostId = uniqueHosts[idx];
      results[idx] = await uploadToSingleHost(
        hostId,
        fileBytes,
        sharedBlob,
        input.fileName,
        input.mimeType,
        input.userApiKeys?.[hostId]
      );
    }
  });

  await Promise.all(workers);
  return results;
}

/**
 * Probes a single public mirror URL with SSRF protection (HEAD with GET Range fallback).
 */
export async function probeMirrorLink(mirror: MirrorEntry): Promise<MirrorEntry> {
  const check = validateSafePublicUrl(mirror.url);
  const nowIso = new Date().toISOString();

  if (!check.valid || !check.normalizedUrl) {
    return {
      ...mirror,
      status: 'dead',
      httpStatus: null,
      latencyMs: null,
      lastCheckedAt: nowIso,
      errorMessage: check.reason || 'URL tidak valid',
    };
  }

  const startedAt = Date.now();
  try {
    let res = await fetch(check.normalizedUrl, {
      method: 'HEAD',
      redirect: 'follow',
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });

    // Some public hosts reject HEAD (405/501) -> fall back to 1-byte Range GET
    if (res.status === 405 || res.status === 501) {
      res = await fetch(check.normalizedUrl, {
        method: 'GET',
        redirect: 'follow',
        headers: {
          'User-Agent': USER_AGENT,
          Range: 'bytes=0-0',
        },
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      });
    }

    // Re-validate final redirected destination against SSRF
    if (res.url) {
      const finalCheck = validateSafePublicUrl(res.url);
      if (!finalCheck.valid) {
        return {
          ...mirror,
          status: 'dead',
          httpStatus: null,
          latencyMs: Date.now() - startedAt,
          lastCheckedAt: nowIso,
          errorMessage: 'Tujuan pengalihan diblokir demi keamanan',
        };
      }
    }

    const latencyMs = Date.now() - startedAt;
    const status = classifyHttpStatus(res.status);
    return {
      ...mirror,
      status,
      httpStatus: res.status,
      latencyMs,
      lastCheckedAt: nowIso,
      errorMessage:
        status === 'alive'
          ? undefined
          : status === 'degraded'
          ? `HTTP ${res.status} — respons terbatas sementara`
          : `HTTP ${res.status} — tautan tidak ditemukan atau kedaluwarsa`,
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    return {
      ...mirror,
      status: 'dead',
      httpStatus: null,
      latencyMs,
      lastCheckedAt: nowIso,
      errorMessage: err instanceof Error && err.name === 'TimeoutError'
        ? 'Waktu tunggu pemeriksaan habis (timeout)'
        : 'Endpoint tidak dapat dijangkau',
    };
  }
}

export async function probeBundleMirrors(mirrors: MirrorEntry[]): Promise<MirrorEntry[]> {
  return Promise.all(mirrors.map((m) => probeMirrorLink(m)));
}
