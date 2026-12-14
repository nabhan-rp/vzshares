import Link from 'next/link';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { Ban, LayoutDashboard } from 'lucide-react';
import { ShareDownloadView } from '@/components/ShareDownloadView';
import {
  evaluateShareAccess,
  type ShareAccessPolicySubject,
} from '@/lib/access-policy';
import { CANONICAL_ORIGIN } from '@/lib/seo-schema';
import {
  formatDateTimeWib,
  toPublicBundle,
  type ShareBundle,
} from '@/lib/shares-core';
import {
  getRawBundleAsync,
  getSlugTombstoneAsync,
  verifyAndConsumeShareAccessKeyAsync,
} from '@/lib/shares-store';
import {
  SESSION_COOKIE_NAME,
  verifySignedPayload,
  type VzSessionUser,
} from '@/lib/vz-accounts';

export const dynamic = 'force-dynamic';

function toPolicySubject(raw: ShareBundle): ShareAccessPolicySubject {
  return {
    slug: raw.slug,
    ownerSub: raw.ownerSub,
    visibility: raw.visibility ?? 'public',
    privacyPreset:
      raw.privacyPreset ?? (raw.hasPassword ? 'public_locked' : 'public_unlocked'),
    accessMode: raw.accessMode ?? (raw.hasPassword ? 'pin' : 'open'),
    allowedEmails: raw.allowedEmails ?? [],
    requireKey: Boolean(raw.requireKey),
    hasPassword: raw.hasPassword,
    isActive: raw.isActive !== false,
    isRevoked: Boolean(raw.isRevoked),
    expiresAt: raw.expiresAt,
  };
}

async function getServerSessionUser(): Promise<VzSessionUser | null> {
  try {
    const cookieStore = await cookies();
    const rawCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!rawCookie) return null;
    const parsed = verifySignedPayload<{ user: VzSessionUser; exp: number }>(rawCookie);
    if (!parsed || !parsed.user || typeof parsed.exp !== 'number') return null;
    if (Date.now() > parsed.exp) return null;
    return parsed.user;
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const raw = await getRawBundleAsync(slug);

  if (!raw) {
    const tombstone = await getSlugTombstoneAsync(slug);
    const title =
      tombstone && !tombstone.reclaimedAt
        ? 'Tautan Dicabut Permanen (410) · VZ Shares'
        : 'Bundel Mirror Tidak Ditemukan · VZ Shares';
    return {
      title,
      description: 'Tautan bundel multi-mirror VZ Shares.',
      robots: { index: false, follow: false, noarchive: true },
    };
  }

  const isConcealed =
    (raw.visibility ?? 'public') !== 'public' ||
    raw.hasPassword ||
    raw.requireKey ||
    raw.isActive === false;

  const title = isConcealed
    ? 'Bundel Terproteksi · VZ Shares'
    : `${raw.title} · VZ Shares`;
  const description = isConcealed
    ? 'Tautan bundel multi-mirror VZ Shares dengan kontrol privasi aktif.'
    : `Unduh ${raw.fileName} melalui ${raw.mirrors.length} mirror dengan pemeriksaan tautan aktif & auto-failover.`;

  return {
    title,
    description,
    robots: {
      index: false,
      follow: false,
      noarchive: true,
    },
    openGraph: {
      title,
      description,
      type: 'website',
      images: [
        {
          url: `${CANONICAL_ORIGIN}/api/og?type=brand`,
          width: 1200,
          height: 630,
          type: 'image/png',
          alt: title,
        },
      ],
    },
  };
}

function TombstoneRevokedScreen({
  slug,
  revokedAt,
  reason,
}: {
  slug: string;
  revokedAt?: string;
  reason?: string;
}) {
  return (
    <div className="mx-auto max-w-xl px-4 py-16 text-center sm:py-20">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-400">
        <Ban className="h-6 w-6" aria-hidden="true" />
      </div>
      <p className="mt-4 font-mono text-xs font-semibold tracking-wide text-red-600 uppercase dark:text-red-400">
        HTTP 410 · TOMBSTONE
      </p>
      <h1 className="mt-2 font-display text-2xl font-bold text-slate-950 dark:text-white">
        Tautan Dicabut Permanen (Tombstone 410)
      </h1>
      <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
        Slug{' '}
        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
          /s/{slug}
        </span>{' '}
        telah dicabut atau dirotasi ke alamat baru oleh pemiliknya. Demi keamanan anti-pembajakan
        tautan, slug ini dikunci dan tidak dapat dipakai ulang oleh pihak lain.
      </p>

      {(revokedAt || reason) && (
        <div className="mx-auto mt-5 max-w-md rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-left font-mono text-xs text-slate-600 dark:border-[#232732] dark:bg-[#101319] dark:text-slate-400">
          {reason && (
            <div>
              Status:{' '}
              <span className="font-semibold text-slate-900 dark:text-slate-200">
                {reason === 'rotated' ? 'Dirotasi ke slug baru' : 'Dicabut pemilik'}
              </span>
            </div>
          )}
          {revokedAt && (
            <div className="mt-1">
              Dicabut pada:{' '}
              <span className="text-slate-900 dark:text-slate-200">
                {formatDateTimeWib(revokedAt, 'id', true)}
              </span>
            </div>
          )}
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/"
          className="inline-flex items-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
        >
          Kembali ke VZ Shares
        </Link>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-[#2C3240] dark:bg-[#171B24] dark:text-slate-200 dark:hover:bg-[#1F2532]"
        >
          <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
          <span>Dashboard Pemilik</span>
        </Link>
      </div>
    </div>
  );
}

export default async function ShareSlugPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ key?: string }>;
}) {
  const { slug } = await params;
  const resolvedSearch = await searchParams;
  const providedKey =
    typeof resolvedSearch?.key === 'string' ? resolvedSearch.key.trim() : '';

  const raw = await getRawBundleAsync(slug);

  if (!raw) {
    const tombstone = await getSlugTombstoneAsync(slug);
    if (tombstone && !tombstone.reclaimedAt) {
      return (
        <TombstoneRevokedScreen
          slug={slug}
          revokedAt={tombstone.revokedAt}
          reason={tombstone.reason}
        />
      );
    }

    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <p className="font-mono text-xs font-semibold text-blue-600 uppercase dark:text-blue-400">
          HTTP 404
        </p>
        <h1 className="mt-2 font-display text-2xl font-bold text-slate-950 dark:text-white">
          Bundel Mirror Tidak Ditemukan
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Tautan bundel yang Anda buka mungkin telah kedaluwarsa atau dihapus oleh pemiliknya.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex items-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          Kembali ke VZ Shares
        </Link>
      </div>
    );
  }

  const viewer = await getServerSessionUser();
  const keyCheck =
    raw.requireKey && providedKey
      ? await verifyAndConsumeShareAccessKeyAsync(raw.slug, providedKey, false)
      : { valid: false };

  const decision = evaluateShareAccess({
    bundle: toPolicySubject(raw),
    viewerSub: viewer?.sub ?? null,
    viewerEmail: viewer?.email ?? null,
    providedKey,
    keyVerified: keyCheck.valid,
  });

  if (decision.code === 'revoked_tombstone') {
    return (
      <TombstoneRevokedScreen
        slug={raw.slug}
        revokedAt={raw.revokedAt ?? undefined}
        reason="revoked"
      />
    );
  }

  const pub = toPublicBundle(raw);
  const redactedPub = decision.isOwner
    ? pub
    : {
        ...pub,
        allowedEmails: undefined,
      };
  const safeInitial = decision.allowed
    ? redactedPub
    : {
        ...redactedPub,
        mirrors: redactedPub.mirrors.map((m) => ({
          ...m,
          url: '',
          directUrl: undefined,
        })),
      };

  return (
    <ShareDownloadView
      initialBundle={safeInitial}
      initiallyLocked={!decision.allowed}
      initialAccess={decision}
      initialKey={providedKey}
    />
  );
}
