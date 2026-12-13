'use client';

import React from 'react';
import {
  Archive,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  Link2,
  Loader2,
  MessageSquare,
  Pencil,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  VzMatrixKey,
  VzMirrorExtensionCompatibility,
  VzPackageInspectionResult,
} from '@/lib/vz-package-guard';
import { useApp } from './AppProviders';

interface VzPackageGuardBannerProps {
  inspecting: boolean;
  inspection: VzPackageInspectionResult | null;
  mirrorCompat: VzMirrorExtensionCompatibility;
  wrapAsZip: boolean;
  onToggleWrapAsZip: (next: boolean) => void;
}

export function VzPackageGuardBanner({
  inspecting,
  inspection,
  mirrorCompat,
  wrapAsZip,
  onToggleWrapAsZip,
}: VzPackageGuardBannerProps) {
  const { t } = useApp();

  if (inspecting) {
    return (
      <div
        role="status"
        className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700 dark:border-[#232732] dark:bg-[#0B0E14] dark:text-slate-300"
      >
        <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400" aria-hidden="true" />
        <span>
          {t(
            'Memeriksa integritas paket VZ Desk (.vz*) dan matriks perlindungan 6-izin...',
            'Inspecting VZ Desk (.vz*) package integrity and 6-permission protection matrix...'
          )}
        </span>
      </div>
    );
  }

  if (!inspection || !inspection.isVzFile) {
    return null;
  }

  const matrixItems: Array<{
    key: VzMatrixKey;
    labelId: string;
    labelEn: string;
    allowed: boolean;
    blockingWhenFalse: boolean;
    offLabelId: string;
    offLabelEn: string;
    onLabelId: string;
    onLabelEn: string;
    Icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
  }> = [
    {
      key: 'view',
      labelId: 'Lihat (View)',
      labelEn: 'View',
      allowed: inspection.matrix.view,
      blockingWhenFalse: true,
      onLabelId: 'Diizinkan',
      onLabelEn: 'Allowed',
      offLabelId: 'Privat / Dilarang',
      offLabelEn: 'Private / Blocked',
      Icon: Eye,
    },
    {
      key: 'comments',
      labelId: 'Komentar',
      labelEn: 'Comments',
      allowed: inspection.matrix.comments,
      blockingWhenFalse: false,
      onLabelId: 'Aktif',
      onLabelEn: 'Enabled',
      offLabelId: 'Nonaktif',
      offLabelEn: 'Disabled',
      Icon: MessageSquare,
    },
    {
      key: 'edit',
      labelId: 'Sunting (Edit)',
      labelEn: 'Edit',
      allowed: inspection.matrix.edit,
      blockingWhenFalse: false,
      onLabelId: 'Aktif',
      onLabelEn: 'Enabled',
      offLabelId: 'Baca Saja',
      offLabelEn: 'Read-Only',
      Icon: Pencil,
    },
    {
      key: 'download',
      labelId: 'Unduh',
      labelEn: 'Download',
      allowed: inspection.matrix.download,
      blockingWhenFalse: true,
      onLabelId: 'Diizinkan',
      onLabelEn: 'Allowed',
      offLabelId: 'No Download',
      offLabelEn: 'No Download',
      Icon: Download,
    },
    {
      key: 'copy',
      labelId: 'Salin (Copy)',
      labelEn: 'Copy',
      allowed: inspection.matrix.copy,
      blockingWhenFalse: true,
      onLabelId: 'Diizinkan',
      onLabelEn: 'Allowed',
      offLabelId: 'Dilarang',
      offLabelEn: 'Blocked',
      Icon: Copy,
    },
    {
      key: 'createShortcuts',
      labelId: 'Buat Pintasan',
      labelEn: 'Create Shortcuts',
      allowed: inspection.matrix.createShortcuts,
      blockingWhenFalse: true,
      onLabelId: 'Diizinkan',
      onLabelEn: 'Allowed',
      offLabelId: 'Dilarang',
      offLabelEn: 'Blocked',
      Icon: Link2,
    },
  ];

  const isAllowed = inspection.allowedToUpload;
  const appLabel = inspection.format?.appName || 'VZ Desk';
  const strictListText = mirrorCompat.strictHosts
    .slice(0, 4)
    .map((h) => h.name)
    .join(', ');
  const strictExtraCount = Math.max(0, mirrorCompat.strictHosts.length - 4);
  const outputZipName = inspection.fileName.toLowerCase().endsWith('.zip')
    ? inspection.fileName
    : `${inspection.fileName}.zip`;

  return (
    <div
      data-testid="vz-package-guard-card"
      role={isAllowed ? 'status' : 'alert'}
      className={`rounded-xl border p-4 text-xs ${
        isAllowed
          ? 'border-emerald-200 bg-emerald-50/40 dark:border-emerald-900/60 dark:bg-emerald-950/20'
          : 'border-red-300 bg-red-50/60 dark:border-red-900/70 dark:bg-red-950/25'
      }`}
    >
      {/* Top header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          {isAllowed ? (
            <ShieldCheck
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
          ) : (
            <ShieldAlert
              className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400"
              aria-hidden="true"
            />
          )}
          <div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-semibold text-slate-900 dark:text-white">
                {t('Kompatibilitas Ekosistem VZ Desk', 'VZ Desk Ecosystem Compatibility')} · {appLabel}
              </span>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {inspection.extension}
                {inspection.isWrappedZip && inspection.innerFileName
                  ? ` (${inspection.innerFileName})`
                  : ''}
              </span>
            </div>
            {(inspection.title || inspection.ownerName || inspection.checksumVerified !== null) && (
              <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                {[
                  inspection.title ? `${t('Dokumen', 'Document')}: ${inspection.title}` : null,
                  inspection.ownerName ? `${t('Pemilik', 'Owner')}: ${inspection.ownerName}` : null,
                  inspection.checksumVerified === true
                    ? t('Integritas SHA-256 terverifikasi', 'SHA-256 integrity verified')
                    : inspection.checksumVerified === false
                      ? t('Integritas SHA-256 gagal', 'SHA-256 integrity failed')
                      : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
          </div>
        </div>

        <span
          data-testid="vz-guard-verdict"
          className={`inline-flex items-center gap-1 font-semibold whitespace-nowrap ${
            isAllowed
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-red-700 dark:text-red-400'
          }`}
        >
          {isAllowed ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('Lolos Matriks 6-Izin', 'Passed 6-Matrix Check')}</span>
            </>
          ) : (
            <>
              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('Unggahan Diblokir', 'Upload Blocked')}</span>
            </>
          )}
        </span>
      </div>

      {/* 6-Matrix Protection Grid */}
      <div
        data-testid="vz-six-matrix-grid"
        className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3"
      >
        {matrixItems.map(({ key, labelId, labelEn, allowed, blockingWhenFalse, onLabelId, onLabelEn, offLabelId, offLabelEn, Icon }) => {
          const isViolation = blockingWhenFalse && !allowed;
          return (
            <div
              key={key}
              data-testid={`vz-matrix-${key}`}
              className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 ${
                isViolation
                  ? 'border-red-300 bg-white text-red-700 dark:border-red-800/80 dark:bg-[#101319] dark:text-red-300'
                  : 'border-slate-200 bg-white text-slate-700 dark:border-[#232732] dark:bg-[#101319] dark:text-slate-300'
              }`}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <Icon
                  className={`h-3.5 w-3.5 shrink-0 ${
                    isViolation
                      ? 'text-red-600 dark:text-red-400'
                      : allowed
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-400 dark:text-slate-500'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate font-medium">{t(labelId, labelEn)}</span>
              </span>
              <span
                className={`shrink-0 font-mono text-[11px] font-semibold ${
                  isViolation
                    ? 'text-red-600 dark:text-red-400'
                    : allowed
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {allowed ? t(onLabelId, onLabelEn) : t(offLabelId, offLabelEn)}
              </span>
            </div>
          );
        })}
      </div>

      {/* Blocking Violations Details */}
      {!isAllowed && inspection.violations.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-red-200/80 pt-2.5 text-red-700 dark:border-red-900/50 dark:text-red-300">
          {inspection.violations.map((v) => (
            <li key={v.code} className="flex items-start gap-1.5">
              <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t(v.messageId, v.messageEn)}</span>
            </li>
          ))}
        </ul>
      )}

      {/* Automatic `.vz*.zip` Wrapper Option for Strict-Extension Mirrors */}
      {isAllowed && !inspection.isWrappedZip && (
        <div className="mt-3 border-t border-emerald-200/80 pt-3 dark:border-emerald-900/50">
          <label className="flex cursor-pointer items-start gap-2.5">
            <input
              type="checkbox"
              data-testid="vz-wrap-zip-checkbox"
              checked={wrapAsZip}
              onChange={(e) => onToggleWrapAsZip(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-blue-600"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                <Archive className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <span>
                  {t(
                    'Bungkus otomatis sebagai arsip .vz*.zip saat unggah',
                    'Automatically wrap as .vz*.zip archive on upload'
                  )}
                </span>
                {wrapAsZip && (
                  <span className="font-mono text-[11px] font-medium text-blue-700 dark:text-blue-400">
                    → {outputZipName}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                {mirrorCompat.recommendZipWrap
                  ? t(
                      `Disarankan aktif otomatis karena ${strictListText}${strictExtraCount > 0 ? ` (+${strictExtraCount} lainnya)` : ''} dapat menolak ekstensi berkas khusus (${inspection.extension}). Isi berkas .vz* tetap utuh di dalam .zip.`,
                      `Recommended and pre-enabled because ${strictListText}${strictExtraCount > 0 ? ` (+${strictExtraCount} more)` : ''} may reject custom file extensions (${inspection.extension}). Your .vz* payload remains intact inside the .zip.`
                    )
                  : t(
                      `Semua mirror terpilih menerima ekstensi ${inspection.extension} secara langsung. Aktifkan opsi ini bila ingin mengemasnya dalam format .zip universal.`,
                      `All selected mirrors accept ${inspection.extension} directly. Enable this option if you prefer universal .zip packaging.`
                    )}
              </p>
            </div>
          </label>
        </div>
      )}
    </div>
  );
}
