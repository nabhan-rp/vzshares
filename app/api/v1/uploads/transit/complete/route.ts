import { createHash, randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  assembleAndPurgeTransitSession,
  authenticateBearerToken,
  finalizeTransitSingleFile,
  getDecryptedHostKeysForUser,
  getTransitSession,
  purgeTransitSessionNow,
  readTransitHeaderBytes,
  type TransitUploadSession,
} from '@/lib/account-vault';
import {
  verifySha256Diff,
  type ShareAccessMode,
  type SharePrivacyPreset,
  type ShareVisibility,
} from '@/lib/access-policy';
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
const VZ_HEADER_INSPECT_MAX_BYTES = 2 * 1024 * 1024; // 2 MiB bounded header read (prevents Worker OOM on 95MB+ .vz*)
const hybridCircuit: CircuitState = {
  cfOpenUntil: 0,
  azureOpenUntil: 0,
  roundRobinCounter: 0,
};

interface ContainerFanoutResponse {
  ok?: boolean;
  error?: string;
  sha256?: string;
  shaVerified?: boolean;
  sourceMode?: string;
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

interface HybridDispatchOutcome {
  result: {
    sha256: string;
    shaVerified: boolean;
    sourceMode: string;
    fileSizeBytes: number;
    outcomes: HostUploadOutcome[];
  } | null;
  shaMismatchError?: string;
  diagnostics: string[];
}

async function dispatchTransitToHybridContainer(params: {
  session: TransitUploadSession;
  singleFileReady: boolean;
  appOrigin: string;
  userApiKeys: Record<string, string>;
}): Promise<HybridDispatchOutcome> {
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

  const diagnostics: string[] = [];
  const azureAvailable = Boolean(azureUrlRaw && azureSecret && /^https:\/\//i.test(azureUrlRaw));
  const cfAvailable = Boolean(cfEnv.FANOUT_CONTAINER);
  if (!azureAvailable && !cfAvailable) {
    diagnostics.push('AZURE_FANOUT_WORKER_URL / AZURE_FANOUT_WORKER_SECRET belum terkonfigurasi.');
    return { result: null, diagnostics };
  }

  const plan = selectHybridContainerOrder({
    mode: getConfiguredRoutingMode(),
    cfAvailable,
    azureAvailable,
    circuit: hybridCircuit,
  });
  hybridCircuit.roundRobinCounter = plan.nextRoundRobinCounter;

  // Ensure Azure is attempted even if its circuit was briefly opened when Cloudflare returns 501
  const attemptOrder = [...plan.order];
  if (azureAvailable && !attemptOrder.includes('azure')) {
    attemptOrder.push('azure');
  }

  const payload = JSON.stringify({
    uploadId: params.session.uploadId,
    appUrl: params.appOrigin,
    fileName: params.session.fileName,
    mimeType: params.session.mimeType,
    totalChunks: params.session.totalChunks,
    totalSize: params.session.totalSize,
    singleFileMode: params.singleFileReady,
    expectedSha256: params.session.contentSha256 || '',
    r2ObjectKey: params.session.r2ObjectKey || '',
    hostIds: params.session.targetHosts,
    userApiKeys: params.userApiKeys,
  });

  const timeoutMs = Math.max(
    240_000,
    Number(process.env.FANOUT_REQUEST_TIMEOUT_MS || cfEnv.FANOUT_REQUEST_TIMEOUT_MS || 0)
  );
  const cooldownMs = Math.max(
    60_000,
    Number(process.env.FANOUT_CIRCUIT_COOLDOWN_SECONDS || 180) * 1000
  );

  for (const pool of attemptOrder) {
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

      if (res.status === 422) {
        const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
        return {
          result: null,
          shaMismatchError:
            errBody?.error || 'Verifikasi diff SHA-256 di container gagal (berkas korup saat transit).',
          diagnostics,
        };
      }

      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
        diagnostics.push(`${pool}: HTTP ${res.status}${errBody?.error ? ` (${errBody.error})` : ''}`);
        if (pool === 'azure') hybridCircuit.azureOpenUntil = Date.now() + cooldownMs;
        if (pool === 'cloudflare') hybridCircuit.cfOpenUntil = Date.now() + cooldownMs;
        continue;
      }

      const data = (await res.json().catch(() => null)) as ContainerFanoutResponse | null;
      if (!data?.ok || !Array.isArray(data.outcomes) || data.outcomes.length === 0) {
        diagnostics.push(`${pool}: respons tidak menyertakan outcomes (image container lama/stub).`);
        if (pool === 'cloudflare') hybridCircuit.cfOpenUntil = Date.now() + cooldownMs;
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
        result: {
          sha256: typeof data.sha256 === 'string' && data.sha256.length === 64 ? data.sha256 : '',
          shaVerified: Boolean(data.shaVerified),
          sourceMode: typeof data.sourceMode === 'string' ? data.sourceMode : 'chunks',
          fileSizeBytes:
            typeof data.fileSizeBytes === 'number' && data.fileSizeBytes > 0
              ? data.fileSizeBytes
              : params.session.totalSize,
          outcomes: normalizedOutcomes,
        },
        diagnostics,
      };
    } catch (err) {
      diagnostics.push(`${pool}: ${err instanceof Error ? err.message : 'timeout/network error'}`);
      if (pool === 'azure') hybridCircuit.azureOpenUntil = Date.now() + cooldownMs;
      if (pool === 'cloudflare') hybridCircuit.cfOpenUntil = Date.now() + cooldownMs;
    }
  }

  return { result: null, diagnostics };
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
      slug?: string;
      title?: string;
      password?: string;
      privacyPreset?: SharePrivacyPreset;
      visibility?: ShareVisibility;
      accessMode?: ShareAccessMode;
      allowedEmails?: string[];
      requireKey?: boolean;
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

    const trimmedPassword = (body.password || '').trim();
    if (
      (body.privacyPreset === 'public_locked' || body.privacyPreset === 'stealth_locked') &&
      !trimmedPassword
    ) {
      return NextResponse.json(
        { error: 'Mode privasi terkunci (PIN) mewajibkan kata sandi/PIN minimal 1 karakter.' },
        { status: 400 }
      );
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
    if (!existingSession.deduplicated && existingSession.uploadedChunks.length < existingSession.totalChunks) {
      return NextResponse.json(
        { error: 'Potongan berkas belum terunggah lengkap. Silakan coba unggah ulang.' },
        { status: 400 }
      );
    }

    // Complete R2 Native Multipart Upload -> guarantees strictly ONE deduplicated file in R2
    const finalized = await finalizeTransitSingleFile(uploadId);
    const activeSession = finalized.session ?? existingSession;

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

    const isVzPackage = isVzEcosystemFileName(activeSession.fileName);

    // Bounded 2 MiB `.vz*` 6-matrix guardrail check BEFORE container dispatch so 95MB+ `.vzdoc`
    // NEVER bypasses the Hybrid Container and NEVER causes Worker 128 MB RAM OOM!
    if (isVzPackage && (activeSession.totalSize > WORKER_FALLBACK_MAX_BYTES || body.wrapVzZip !== true)) {
      const headerSlice = await readTransitHeaderBytes(uploadId, VZ_HEADER_INSPECT_MAX_BYTES);
      if (headerSlice) {
        const rawInspection = await inspectVzUploadBuffer(new Uint8Array(headerSlice), activeSession.fileName);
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
      }
    }

    // Path 1: Zero-RAM Hybrid Container Fan-Out (Azure Container Apps 1 GiB RAM / CF Containers)
    // Runs for all files (including >35 MB .vz* packages after bounded header guard) unless small .vz* needs ZIP wrapping
    const shouldTryContainer =
      !isVzPackage || body.wrapVzZip !== true || activeSession.totalSize > WORKER_FALLBACK_MAX_BYTES;

    if (shouldTryContainer) {
      const dispatch = await dispatchTransitToHybridContainer({
        session: activeSession,
        singleFileReady: finalized.singleFileReady,
        appOrigin,
        userApiKeys: mergedKeys,
      });

      if (dispatch.shaMismatchError) {
        await purgeTransitSessionNow(uploadId).catch(() => {});
        return NextResponse.json({ error: dispatch.shaMismatchError }, { status: 422 });
      }

      if (dispatch.result) {
        const containerResult = dispatch.result;
        if (activeSession.contentSha256 && containerResult.sha256) {
          const diff = verifySha256Diff(activeSession.contentSha256, containerResult.sha256);
          if (!diff.matched) {
            await purgeTransitSessionNow(uploadId).catch(() => {});
            return NextResponse.json(
              {
                error:
                  'Verifikasi diff SHA-256 gagal setelah reassembly container. Silakan unggah ulang berkas Anda.',
              },
              { status: 422 }
            );
          }
        }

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

        let bundle;
        try {
          bundle = await createBundleAsync({
            slug: body.slug,
            title: (body.title || activeSession.fileName).trim().slice(0, 120),
            fileName: activeSession.fileName,
            fileSizeBytes: containerResult.fileSizeBytes,
            mimeType: activeSession.mimeType,
            sha256: containerResult.sha256 || activeSession.contentSha256 || undefined,
            expiresInDays: body.expiresInDays ?? null,
            ownerSub,
            ownerLabel: user?.name || (bearer ? `API (${bearer.label})` : 'Anonim'),
            password: trimmedPassword || undefined,
            privacyPreset: body.privacyPreset,
            visibility: body.visibility,
            accessMode: body.accessMode,
            allowedEmails: body.allowedEmails,
            requireKey: body.requireKey,
            notes: body.notes,
            mirrors: successfulMirrors,
          });
        } catch (slugErr) {
          return NextResponse.json(
            { error: slugErr instanceof Error ? slugErr.message : 'Slug kustom tidak tersedia.' },
            { status: 409 }
          );
        }

        return NextResponse.json(
          {
            bundle,
            deduplicated: activeSession.deduplicated,
            sha256Verified: containerResult.shaVerified || Boolean(activeSession.contentSha256),
            sourceMode: containerResult.sourceMode,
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

      if (activeSession.totalSize > WORKER_FALLBACK_MAX_BYTES) {
        await purgeTransitSessionNow(uploadId).catch(() => {});
        const diagText =
          dispatch.diagnostics.length > 0 ? ` Detail: ${dispatch.diagnostics.join(' | ')}.` : '';
        return NextResponse.json(
          {
            error: `Container fan-out tidak merespons untuk berkas > 35 MB.${diagText} Pastikan image container v2.1 aktif di Azure Container Apps atau pilih mirror unggah langsung tanpa R2 (VZ Files, Gofile, Pixeldrain, Buzzheavier, VikingFile).`,
            diagnostics: dispatch.diagnostics,
          },
          { status: 503 }
        );
      }
    }

    // Path 2: Memory-safe Zero-Copy Sequential Worker Fallback (<= 35 MiB or small .vz* ZIP wrap)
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

    // Full SHA-256 diff verification against browser-computed digest
    const rawSha256 = createHash('sha256').update(fileBuffer).digest('hex');
    if (session.contentSha256) {
      const diff = verifySha256Diff(session.contentSha256, rawSha256);
      if (!diff.matched) {
        await purgeTransitSessionNow(uploadId).catch(() => {});
        return NextResponse.json(
          { error: 'Verifikasi diff SHA-256 gagal: isi berkas tidak cocok dengan hash asal.' },
          { status: 422 }
        );
      }
    }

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

    const sha256 =
      effectiveFileName === session.fileName
        ? rawSha256
        : createHash('sha256').update(fileBuffer).digest('hex');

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
      // Immediate ref-counted cleanup right after fan-out finishes so staged bytes don't accumulate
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

    let bundle;
    try {
      bundle = await createBundleAsync({
        slug: body.slug,
        title: (body.title || effectiveFileName).trim().slice(0, 120),
        fileName: effectiveFileName,
        fileSizeBytes: fileBuffer.length,
        mimeType: effectiveMimeType,
        sha256,
        expiresInDays: body.expiresInDays ?? null,
        ownerSub,
        ownerLabel: user?.name || (bearer ? `API (${bearer.label})` : 'Anonim'),
        password: trimmedPassword || undefined,
        privacyPreset: body.privacyPreset,
        visibility: body.visibility,
        accessMode: body.accessMode,
        allowedEmails: body.allowedEmails,
        requireKey: body.requireKey,
        notes: body.notes,
        mirrors: successfulMirrors,
      });
    } catch (slugErr) {
      return NextResponse.json(
        { error: slugErr instanceof Error ? slugErr.message : 'Slug kustom tidak tersedia.' },
        { status: 409 }
      );
    }

    return NextResponse.json(
      {
        bundle,
        deduplicated: session.deduplicated,
        sha256Verified: Boolean(session.contentSha256),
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
