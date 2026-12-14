/**
 * Browser-Direct Zero-Hop Upload Helpers (0 Server Hop, 0 R2 Storage Cost).
 *
 * Enables files of any size (including > 5 GB / Unlimited) to be uploaded directly
 * from the user's browser to CORS-capable & presigned-multipart mirror endpoints:
 * - vzfiles / vikingfile: Presigned S3 multipart upload (matching files.vz.gay's vikingApi.ts)
 * - gofile: Direct server-assigned CORS multipart upload
 * - pixeldrain: Direct CORS PUT upload (up to 20 GB)
 * - buzzheavier: Direct CORS PUT upload (Unlimited)
 * - filebin: Direct CORS POST upload (up to 10 GB)
 *
 * If a browser blocks CORS on a host, returns `{ ok: false, corsBlocked: true }` so the caller
 * can gracefully fall back to server relay / chunked transit when within transit size limits.
 */

export interface DirectUploadProgressEvent {
  loadedBytes: number;
  totalBytes: number;
  percent: number;
  partIndex?: number;
  totalParts?: number;
  phase?: 'init' | 'uploading' | 'finalizing';
}

export interface DirectBrowserUploadResult {
  hostId: string;
  hostName: string;
  ok: boolean;
  url?: string;
  latencyMs: number;
  corsBlocked?: boolean;
  error?: string;
}

function sendXhr(params: {
  method: 'PUT' | 'POST';
  url: string;
  body: Blob | FormData;
  headers?: Record<string, string>;
  onProgress?: (loaded: number, total: number) => void;
  signal?: AbortSignal;
}): Promise<{ status: number; responseText: string; etag: string | null }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(params.method, params.url, true);
    if (params.headers) {
      for (const [k, v] of Object.entries(params.headers)) {
        xhr.setRequestHeader(k, v);
      }
    }

    const onAbort = () => xhr.abort();
    if (params.signal) {
      if (params.signal.aborted) {
        reject(new DOMException('Unggahan dibatalkan.', 'AbortError'));
        return;
      }
      params.signal.addEventListener('abort', onAbort, { once: true });
    }

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && params.onProgress) {
        params.onProgress(ev.loaded, ev.total);
      }
    };

    xhr.onload = () => {
      if (params.signal) params.signal.removeEventListener('abort', onAbort);
      const etag = xhr.getResponseHeader('etag') || xhr.getResponseHeader('ETag');
      resolve({ status: xhr.status, responseText: xhr.responseText, etag });
    };

    xhr.onerror = () => {
      if (params.signal) params.signal.removeEventListener('abort', onAbort);
      reject(new TypeError('CORS_OR_NETWORK_ERROR'));
    };

    xhr.onabort = () => {
      if (params.signal) params.signal.removeEventListener('abort', onAbort);
      reject(new DOMException('Unggahan dibatalkan.', 'AbortError'));
    };

    xhr.send(params.body);
  });
}

async function uploadVikingMultipartDirect(params: {
  baseEndpoint: string; // e.g. 'https://files.vz.gay/api/viking' or 'https://vikingfile.com/api'
  file: File;
  apiKey?: string;
  onProgress?: (ev: DirectUploadProgressEvent) => void;
  signal?: AbortSignal;
}): Promise<string> {
  const isVzFiles = params.baseEndpoint.includes('files.vz.gay');
  const initUrl = `${params.baseEndpoint}/get-upload-url`;

  params.onProgress?.({
    loadedBytes: 0,
    totalBytes: params.file.size,
    percent: 0,
    phase: 'init',
  });

  const initBody = new FormData();
  initBody.append('size', String(params.file.size));
  if (params.apiKey) initBody.append('user', params.apiKey);

  const initRes = await fetch(initUrl, {
    method: 'POST',
    body: initBody,
    signal: params.signal,
  });
  if (!initRes.ok) {
    throw new Error(`HTTP ${initRes.status}`);
  }
  const initData = (await initRes.json()) as {
    uploadId?: string;
    key?: string;
    partSize?: number;
    numberParts?: number;
    urls?: string[];
  };

  if (!initData.uploadId || !initData.key || !Array.isArray(initData.urls) || initData.urls.length === 0) {
    throw new Error('Respons presigned multipart tidak lengkap');
  }

  const totalParts = initData.urls.length;
  const partSize = initData.partSize || Math.ceil(params.file.size / totalParts);
  const completedParts: Array<{ partNumber: number; etag: string }> = [];
  let completedBytes = 0;

  for (let i = 0; i < totalParts; i += 1) {
    const start = i * partSize;
    const end = Math.min(params.file.size, start + partSize);
    const chunk = params.file.slice(start, end);

    const putRes = await sendXhr({
      method: 'PUT',
      url: initData.urls[i],
      body: chunk,
      signal: params.signal,
      onProgress: (loaded) => {
        if (params.onProgress && params.file.size > 0) {
          const totalLoaded = Math.min(params.file.size, completedBytes + loaded);
          params.onProgress({
            loadedBytes: totalLoaded,
            totalBytes: params.file.size,
            percent: Math.min(98, Math.round((totalLoaded / params.file.size) * 100)),
            partIndex: i + 1,
            totalParts,
            phase: 'uploading',
          });
        }
      },
    });

    if (putRes.status < 200 || putRes.status >= 300) {
      throw new Error(`Gagal mengunggah part ${i + 1} (HTTP ${putRes.status})`);
    }
    completedBytes += chunk.size;
    completedParts.push({
      partNumber: i + 1,
      etag: (putRes.etag || `"part-${i + 1}"`).replace(/^"+|"+$/g, ''),
    });
  }

  params.onProgress?.({
    loadedBytes: params.file.size,
    totalBytes: params.file.size,
    percent: 99,
    partIndex: totalParts,
    totalParts,
    phase: 'finalizing',
  });

  const completeForm = new FormData();
  completeForm.append('key', initData.key);
  completeForm.append('uploadId', initData.uploadId);
  completeForm.append('filename', params.file.name);
  if (params.apiKey) completeForm.append('user', params.apiKey);
  completedParts.forEach((p, idx) => {
    completeForm.append(`parts[${idx}][PartNumber]`, String(p.partNumber));
    completeForm.append(`parts[${idx}][ETag]`, p.etag);
  });

  const doneRes = await fetch(`${params.baseEndpoint}/complete-upload`, {
    method: 'POST',
    body: completeForm,
    signal: params.signal,
  });
  const doneJson = (await doneRes.json().catch(() => null)) as { url?: string; hash?: string } | null;
  if (!doneRes.ok || (!doneJson?.url && !doneJson?.hash)) {
    throw new Error(`HTTP ${doneRes.status}`);
  }
  params.onProgress?.({
    loadedBytes: params.file.size,
    totalBytes: params.file.size,
    percent: 100,
    partIndex: totalParts,
    totalParts,
    phase: 'finalizing',
  });
  if (isVzFiles && doneJson.hash) {
    return `https://files.vz.gay/?f=${encodeURIComponent(doneJson.hash)}`;
  }
  return doneJson.url || `https://vikingfile.com/f/${encodeURIComponent(doneJson.hash || '')}`;
}

export async function uploadDirectFromBrowser(params: {
  hostId: string;
  hostName: string;
  file: File;
  apiKey?: string;
  onProgress?: (ev: DirectUploadProgressEvent) => void;
  signal?: AbortSignal;
}): Promise<DirectBrowserUploadResult> {
  const startedAt = Date.now();
  const emitLinearProgress = (loaded: number, total: number) => {
    if (!params.onProgress) return;
    const effectiveTotal = params.file.size > 0 ? params.file.size : total;
    const scaledLoaded =
      total > 0 && params.file.size > 0
        ? Math.min(params.file.size, Math.round((loaded / total) * params.file.size))
        : loaded;
    params.onProgress({
      loadedBytes: scaledLoaded,
      totalBytes: effectiveTotal,
      percent: effectiveTotal > 0 ? Math.min(99, Math.round((scaledLoaded / effectiveTotal) * 100)) : 0,
      phase: 'uploading',
    });
  };

  try {
    let url: string | null = null;

    if (params.hostId === 'vzfiles') {
      url = await uploadVikingMultipartDirect({
        baseEndpoint: 'https://files.vz.gay/api/viking',
        file: params.file,
        apiKey: params.apiKey,
        onProgress: params.onProgress,
        signal: params.signal,
      });
    } else if (params.hostId === 'vikingfile') {
      url = await uploadVikingMultipartDirect({
        baseEndpoint: 'https://vikingfile.com/api',
        file: params.file,
        apiKey: params.apiKey,
        onProgress: params.onProgress,
        signal: params.signal,
      });
    } else if (params.hostId === 'gofile') {
      params.onProgress?.({ loadedBytes: 0, totalBytes: params.file.size, percent: 0, phase: 'init' });
      const srvRes = await fetch('https://api.gofile.io/servers', { signal: params.signal });
      const srvJson = (await srvRes.json()) as { data?: { servers?: Array<{ name?: string }> } };
      const srvName = srvJson?.data?.servers?.[0]?.name || 'store1';
      const form = new FormData();
      form.append('file', params.file, params.file.name);
      const headers: Record<string, string> = {};
      if (params.apiKey) headers.Authorization = `Bearer ${params.apiKey}`;
      const res = await sendXhr({
        method: 'POST',
        url: `https://${srvName}.gofile.io/contents/uploadfile`,
        body: form,
        headers,
        signal: params.signal,
        onProgress: emitLinearProgress,
      });
      const data = JSON.parse(res.responseText || '{}') as { data?: { downloadPage?: string } };
      if (res.status >= 200 && res.status < 300 && data?.data?.downloadPage) {
        url = data.data.downloadPage;
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else if (params.hostId === 'pixeldrain') {
      const headers: Record<string, string> = {};
      if (params.apiKey) {
        headers.Authorization = `Basic ${btoa(`:${params.apiKey}`)}`;
      }
      const res = await sendXhr({
        method: 'PUT',
        url: `https://pixeldrain.com/api/file/${encodeURIComponent(params.file.name)}`,
        body: params.file,
        headers,
        signal: params.signal,
        onProgress: emitLinearProgress,
      });
      const data = JSON.parse(res.responseText || '{}') as { id?: string; message?: string };
      if (res.status >= 200 && res.status < 300 && data?.id) {
        url = `https://pixeldrain.com/u/${data.id}`;
      } else {
        throw new Error(data?.message || `HTTP ${res.status}`);
      }
    } else if (params.hostId === 'buzzheavier') {
      const headers: Record<string, string> = {};
      if (params.apiKey) headers.Authorization = `Bearer ${params.apiKey}`;
      const res = await sendXhr({
        method: 'PUT',
        url: `https://w.buzzheavier.com/${encodeURIComponent(params.file.name)}`,
        body: params.file,
        headers,
        signal: params.signal,
        onProgress: emitLinearProgress,
      });
      const data = JSON.parse(res.responseText || '{}') as { data?: { id?: string } };
      if (res.status >= 200 && res.status < 300 && data?.data?.id) {
        url = `https://buzzheavier.com/${data.data.id}`;
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else if (params.hostId === 'filebin') {
      const binId = `vzs-${Math.random().toString(36).slice(2, 12)}`;
      const targetUrl = `https://filebin.net/${binId}/${encodeURIComponent(params.file.name)}`;
      const res = await sendXhr({
        method: 'POST',
        url: targetUrl,
        body: params.file,
        headers: { 'Content-Type': 'application/octet-stream' },
        signal: params.signal,
        onProgress: emitLinearProgress,
      });
      if (res.status >= 200 && res.status < 300) {
        url = targetUrl;
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } else {
      return {
        hostId: params.hostId,
        hostName: params.hostName,
        ok: false,
        latencyMs: Date.now() - startedAt,
        corsBlocked: true,
        error: 'Host memerlukan jalur unggah relay.',
      };
    }

    if (!url) throw new Error('Endpoint tidak mengembalikan tautan unduhan');
    params.onProgress?.({
      loadedBytes: params.file.size,
      totalBytes: params.file.size,
      percent: 100,
      phase: 'finalizing',
    });
    return {
      hostId: params.hostId,
      hostName: params.hostName,
      ok: true,
      url,
      latencyMs: Date.now() - startedAt,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    const isCors = err instanceof TypeError;
    return {
      hostId: params.hostId,
      hostName: params.hostName,
      ok: false,
      latencyMs: Date.now() - startedAt,
      corsBlocked: isCors,
      error: isCors
        ? 'Koneksi langsung dibatasi CORS peramban'
        : err instanceof Error
          ? err.message
          : 'Gagal mengunggah langsung',
    };
  }
}
