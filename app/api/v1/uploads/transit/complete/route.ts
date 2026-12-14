import { createHash, randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  assembleAndPurgeTransitSession,
  authenticateBearerToken,
  getDecryptedHostKeysForUser,
  getTransitSession,
  purgeTransitSessionNow,
  type TransitUploadSession,
} from '@/lib/account-vault';
import { getCloudflareBindings } from '@/lib/cf-env';
import { HOST_MAP } from '@/lib/hosts-registry';
import {
  getConfiguredRoutingMode,
  selectHybridContainerOrder,
  type CircuitState,
} from '@/lib/hybrid-dispatcher';
import { fanoutUploadToMirrors, type HostUploadOutcome } from '@/lib/mirror-connectors';
import { validateSafePublicUrl, type MirrorEntry } from '@/lib/shares-core';
import { createBundleAsync } from '@/lib/shares-store';
import { getSessionFromRequest, isSameOriginMutation } from '@/lib/vz-accounts';
import {
  inspectVzUploadBuffer,
  isVzEcosystemFileName,
  wrapVzFileAsZip,
} from '@/lib/vz-package-guard';
import { verifyVzPackageWithServiceBinding } from '@/lib/vz-service-bridge';

const WORKER_FALLBACK_MAX_BYTES = 35 * 1024 * 1024; // 35 MiB safe sequential zero-copy fallback limit
const hybridCircuit: CircuitState = {
  cfOpenUntil: 0,
  azureOpenUntil: 0,
  roundRobinCounter: 0,
};

interface ContainerFanoutResponse {
  ok?: boolean;
  sha256?: string;
  fileSizeBytes?: number;
  outcomes?: Array<{
    hostId?: string;
    hostName?: string;
    ok?: boolean;
    url?: string;
    latencyMs?: number;
    error?: string;
  }>;
}

async function dispatchTransitToHybridContainer(params: {
  session: TransitUploadSession;
  appOrigin: string;
  userApiKeys: Record<string, string>;
}): Promise<{ sha256: string; fileSizeBytes: number; outcomes: HostUploadOutcome[] } | null> {
  const cfEnv = getCloudflareBindings();
  const azureUrlRaw = (
    process.env.AZURE_FANOUT_WORKER_URL ||
    cfEnv.AZURE_FANOUT_WORKER_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  const azureSecret = (
    process.env.AZURE_FANOUT_WORKER_SECRET ||
    cfEnv.AZURE_FANOUT_WORKER_SECRET ||
    ''
  ).trim();
  const rpcSecret = (
    process.env.INTERNAL_RPC_SECRET ||
    cfEnv.INTERNAL_RPC_SECRET ||
    ''
  ).trim();

  const azureAvailable = Boolean(azureUrlRaw && azureSecret && /^https:\/\//i.test(azureUrlRaw));
  const cfAvailable = Boolean(cfEnv.FANOUT_CONTAINER);
  if (!azureAvailable && !cfAvailable) return null;

  const plan = selectHybridContainerOrder({
    mode: getConfiguredRoutingMode(),
    cfAvailable,
    azureAvailable,
    circuit: hybridCircuit,
  });
  hybridCircuit.roundRobinCounter = plan.nextRoundRobinCounter;

  const payload = JSON.stringify({
    uploadId: params.session.uploadId,
    appUrl: params.appOrigin,
    fileName: params.session.fileName,
    mimeType: params.session.mimeType,
    totalChunks: params.session.totalChunks,
    totalSize: params.session.totalSize,
    hostIds: params.session.targetHosts,
    userApiKeys: params.userApiKeys,
  });

  const timeoutMs = Math.max(
    90_000,
    Number(process.env.FANOUT_REQUEST_TIMEOUT_MS || cfEnv.FANOUT_REQUEST_TIMEOUT_MS || 0)
  );
  const cooldownMs = Math.max(
    60_000,
    Number(process.env.FANOUT_CIRCUIT_COOLDOWN_SECONDS || 300) * 1000
  );

  for (const pool of plan.order) {
    try {
      let res: Response;
      if (pool === 'azure' && azureAvailable) {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${azureSecret}`,
        };
        if (rpcSecret) headers['X-VZ-Internal-Secret'] = rpcSecret;
        res = await fetch(`${azureUrlRaw}/fanout`, {
          method: 'POST',
          headers,
          body: payload,
          signal: AbortSignal.timeout(timeoutMs),
        });
      } else if (pool === 'cloudflare' && cfEnv.FANOUT_CONTAINER) {
        const stub = cfEnv.FANOUT_CONTAINER.get(
          cfEnv.FANOUT_CONTAINER.idFromName(`fanout-${params.session.uploadId.slice(0, 8)}`)
        );
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'x-vz-internal-container': '1',
        };
        if (azureSecret) headers.Authorization = `Bearer ${azureSecret}`;
        if (rpcSecret) headers['X-VZ-Internal-Secret'] = rpcSecret;
        res = await stub.fetch('https://container.internal/fanout', {
          method: 'POST',
          headers,
          body: payload,
          signal: AbortSignal.timeout(timeoutMs),
        });
      } else {
        continue;
      }

      if (!res.ok) {
        if (pool === 'azure') hybridCircuit.azureOpenUntil = Date.now() + cooldownMs;
        if (pool === 'cloudflare') hybridCircuit.cfOpenUntil = Date.now() + cooldownMs;
        continue;
      }

      const data = (await res.json().catch(() => null)) as ContainerFanoutResponse | null;
      if (!data?.ok || !Array.isArray(data.outcomes) || data.outcomes.length === 0) {
        // Container is still on legacy stub image (no /fanout outcomes) — fall through to peer/Worker fallback
        continue;
      }

      const nowIso = new Date().toISOString();
      const normalizedOutcomes: HostUploadOutcome[] = data.outcomes.map((item) => {
        const hostId = String(item.hostId || '').trim();
        const host = HOST_MAP[hostId];
        const hostName = item.hostName || host?.name || hostId;
        const domain = host?.domain || hostId;
        const retention = host?.retention || '30 hari';

        if (item.ok && item.url) {
          const check = validateSafePublicUrl(item.url);
          if (check.valid && check.normalizedUrl) {
            return {
              hostId,
              hostName,
              ok: true,
              mirror: {
                id: `m-${randomUUID().slice(0, 8)}`,
                hostId,
                hostName,
                domain,
                url: check.normalizedUrl,
                status: 'alive',
                httpStatus: 200,
                latencyMs: typeof item.latencyMs === 'number' ? item.latencyMs : null,
                lastCheckedAt: nowIso,
                retention,
              },
            };
          }
          return {
            hostId,
            hostName,
            ok: false,
            error: 'Tautan yang dikembalikan host tidak lolos validasi keamanan',
          };
        }

        return {
          hostId,
          hostName,
          ok: false,
          error: item.error || 'Gagal mengunggah ke mirror',
        };
      });

      return {
        sha256: typeof data.sha256 === 'string' && data.sha256.length === 64 ? data.sha256 : '',
        fileSizeBytes:
          typeof data.fileSizeBytes === 'number' && data.fileSizeBytes > 0
            ? data.fileSizeBytes
            : params.session.totalSize,
        outcomes: normalizedOutcomes,
      };
    } catch {
      if (pool === 'azure') hybridCircuit.azureOpenUntil = Date.now() + cooldownMs;
      if (pool === 'cloudflare') hybridCircuit.cfOpenUntil = Date.now() + cooldownMs;
    }
  }

  return null;
}

export async function POST(req: NextRequest) {
  let uploadId = '';
  try {
    const bearer = await authenticateBearerToken(req.headers.get('authorization'));
    if (!bearer && !isSameOriginMutation(req)) {
      return NextResponse.json({ error: 'Origin tidak valid.' }, { status: 403 });
    }
    const user = getSessionFromRequest(req);
    const ownerSub = bearer?.ownerSub ?? user?.sub ?? null;

    let body: {
      uploadId?: string;
      title?: string;
      password?: string;
      expiresInDays?: number | null;
      notes?: string;
      apiKeys?: Record<string, string>;
      wrapVzZip?: boolean;
    };

    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Payload tidak valid.' }, { status: 400 });
    }

    uploadId = (body.uploadId || '').trim();
    if (!uploadId) {
      return NextResponse.json({ error: 'uploadId diperlukan.' }, { status: 400 });
    }

    const existingSession = await getTransitSession(uploadId);
    if (!existingSession || existingSession.status !== 'staging') {
      return NextResponse.json(
        { error: 'Potongan berkas belum lengkap atau sesi transit kedaluwarsa.' },
        { status: 400 }
      );
    }
    if (existingSession.ownerSub && existingSession.ownerSub !== ownerSub) {
      return NextResponse.json(
        { error: 'Anda tidak memiliki izin menyelesaikan sesi unggahan ini.' },
        { status: 403 }
      );
    }
    if (existingSession.uploadedChunks.length < existingSession.totalChunks) {
      return NextResponse.json(
        { error: 'Potongan berkas belum terunggah lengkap. Silakan coba unggah ulang.' },
        { status: 400 }
      );
    }

    const storedHostKeys = ownerSub ? await getDecryptedHostKeysForUser(ownerSub) : {};
    const mergedKeys: Record<string, string> = {
      ...storedHostKeys,
      ...(body.apiKeys || {}),
    };

    const cfEnv = getCloudflareBindings();
    const appOrigin = (
      process.env.APP_URL ||
      cfEnv.APP_URL ||
      req.nextUrl.origin ||
      'https://shares.vz.gay'
    ).replace(/\/+$/, '');

    const isVzPackage = isVzEcosystemFileName(existingSession.fileName);

    // Path 1: Zero-RAM Hybrid Container Fan-Out (Azure Container Apps 1 GiB RAM / CF Containers)
    // Streams chunks from R2 directly to disk inside the container (supports 10 MB – 5 GB without Worker OOM).
    if (!isVzPackage) {
      const containerResult = await dispatchTransitToHybridContainer({
        session: existingSession,
        appOrigin,
        userApiKeys: mergedKeys,
      });

      if (containerResult) {
        await purgeTransitSessionNow(uploadId).catch(() => {});

        const successfulMirrors = containerResult.outcomes
          .filter((o) => o.ok && o.mirror)
          .map((o) => o.mirror as MirrorEntry);

        if (successfulMirrors.length === 0) {
          return NextResponse.json(
            {
              error: 'Semua mirror tujuan tidak dapat dihubungi saat ini.',
              outcomes: containerResult.outcomes.map((o) => ({
                hostId: o.hostId,
                hostName: o.hostName,
                ok: o.ok,
                error: o.error,
              })),
            },
            { status: 502 }
          );
        }

        const bundle = await createBundleAsync({
          title: (body.title || existingSession.fileName).trim().slice(0, 120),
          fileName: existingSession.fileName,
          fileSizeBytes: containerResult.fileSizeBytes,
          mimeType: existingSession.mimeType,
          sha256: containerResult.sha256 || undefined,
          expiresInDays: body.expiresInDays ?? null,
          ownerSub,
          ownerLabel: user?.name || (bearer ? `API (${bearer.label})` : 'Anonim'),
          password: body.password,
          notes: body.notes,
          mirrors: successfulMirrors,
        });

        return NextResponse.json(
          {
            bundle,
            outcomes: containerResult.outcomes.map((o) => ({
              hostId: o.hostId,
              hostName: o.hostName,
              ok: o.ok,
              url: o.mirror?.url,
              latencyMs: o.mirror?.latencyMs,
              error: o.error,
            })),
          },
          { status: 201 }
        );
      }

      if (existingSession.totalSize > WORKER_FALLBACK_MAX_BYTES) {
        await purgeTransitSessionNow(uploadId).catch(() => {});
        return NextResponse.json(
          {
            error:
              'Berkas > 35 MB membutuhkan container fan-out aktif (Azure Container Apps / Cloudflare Containers) yang mendukung endpoint /fanout. Perbarui image container atau pilih mirror unggah langsung (VZ Files, Gofile, Pixeldrain, Buzzheavier, VikingFile).',
          },
          { status: 503 }
        );
      }
    }

    // Path 2: Memory-safe Zero-Copy Sequential Worker Fallback (<= 35 MiB or .vz* package inspection)
    const assembled = await assembleAndPurgeTransitSession(uploadId);
    if (!assembled) {
      return NextResponse.json(
        { error: 'Potongan berkas belum lengkap atau sesi transit kedaluwarsa.' },
        { status: 400 }
      );
    }

    const { session } = assembled;
    let fileBuffer = assembled.fileBuffer;
    let effectiveFileName = session.fileName;
    let effectiveMimeType = session.mimeType;

    // Server-side VZ Desk `.vz*` 6-matrix protection enforcement on assembled chunked uploads
    const rawInspection = await inspectVzUploadBuffer(new Uint8Array(fileBuffer), effectiveFileName);
    const vzInspection = rawInspection.isVzFile
      ? await verifyVzPackageWithServiceBinding(rawInspection)
      : rawInspection;

    if (vzInspection.isVzFile && !vzInspection.allowedToUpload) {
      await purgeTransitSessionNow(uploadId).catch(() => {});
      const firstViolation = vzInspection.violations[0];
      return NextResponse.json(
        {
          error:
            firstViolation?.messageId ||
            'Unggahan berkas VZ Desk (.vz*) diblokir oleh matriks perlindungan 6-izin.',
          vzGuard: {
            extension: vzInspection.extension,
            matrix: vzInspection.matrix,
            violations: vzInspection.violations,
          },
        },
        { status: 403 }
      );
    }

    if (vzInspection.isVzFile && !vzInspection.isWrappedZip && body.wrapVzZip === true) {
      const wrapped = wrapVzFileAsZip(new Uint8Array(fileBuffer), effectiveFileName);
      fileBuffer = Buffer.from(wrapped.bytes);
      effectiveFileName = wrapped.fileName;
      effectiveMimeType = wrapped.mimeType;
    }

    const sha256 = createHash('sha256').update(fileBuffer).digest('hex');

    let outcomes: HostUploadOutcome[];
    try {
      outcomes = await fanoutUploadToMirrors({
        fileBuffer,
        fileName: effectiveFileName,
        mimeType: effectiveMimeType,
        hostIds: session.targetHosts,
        userApiKeys: mergedKeys,
      });
    } finally {
      // Immediate cleanup right after fan-out finishes so staged bytes don't accumulate daily storage cost
      await purgeTransitSessionNow(uploadId).catch(() => {});
    }

    const successfulMirrors = outcomes
      .filter((o) => o.ok && o.mirror)
      .map((o) => o.mirror as MirrorEntry);

    if (successfulMirrors.length === 0) {
      return NextResponse.json(
        {
          error: 'Semua mirror tujuan tidak dapat dihubungi saat ini.',
          outcomes: outcomes.map((o) => ({
            hostId: o.hostId,
            hostName: o.hostName,
            ok: o.ok,
            error: o.error,
          })),
        },
        { status: 502 }
      );
    }

    const bundle = await createBundleAsync({
      title: (body.title || effectiveFileName).trim().slice(0, 120),
      fileName: effectiveFileName,
      fileSizeBytes: fileBuffer.length,
      mimeType: effectiveMimeType,
      sha256,
      expiresInDays: body.expiresInDays ?? null,
      ownerSub,
      ownerLabel: user?.name || (bearer ? `API (${bearer.label})` : 'Anonim'),
      password: body.password,
      notes: body.notes,
      mirrors: successfulMirrors,
    });

    return NextResponse.json(
      {
        bundle,
        outcomes: outcomes.map((o) => ({
          hostId: o.hostId,
          hostName: o.hostName,
          ok: o.ok,
          url: o.mirror?.url,
          latencyMs: o.mirror?.latencyMs,
          error: o.error,
        })),
      },
      { status: 201 }
    );
  } catch (err) {
    if (uploadId) {
      await purgeTransitSessionNow(uploadId).catch(() => {});
    }
    const detail = err instanceof Error ? err.message : 'Kesalahan internal server saat menyelesaikan unggahan.';
    return NextResponse.json(
      { error: `Gagal menyelesaikan distribusi mirror: ${detail}` },
      { status: 500 }
    );
  }
}
