'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  Download,
  EyeOff,
  FileUp,
  Globe,
  KeyRound,
  LayoutDashboard,
  Link2,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  normalizeAllowedEmails,
  type ShareAccessMode,
  type SharePrivacyPreset,
} from '@/lib/access-policy';
import {
  computeFileSha256Streaming,
  sha256HexOfBuffer,
} from '@/lib/browser-sha256';
import { uploadDirectFromBrowser } from '@/lib/direct-browser-upload';
import {
  HOST_MAP,
  LIVE_CONNECTOR_HOSTS,
  MIRROR_HOSTS,
  UPLOAD_PROFILES,
  type MirrorHost,
} from '@/lib/hosts-registry';
import {
  formatBytes,
  formatMirrorExports,
  type ExportFormat,
  type PublicShareBundle,
} from '@/lib/shares-core';
import {
  DIRECT_WORKER_MAX_BYTES,
  planUploadExecution,
  R2_TRANSIT_MAX_BYTES,
  type AdaptiveDeviceHints,
} from '@/lib/upload-router';
import {
  buildAggregateTransferSnapshot,
  computeSpeedAndEta,
  createInitialHostTelemetryList,
  sendBrowserUploadXhr,
  type HostUploadTelemetry,
} from '@/lib/upload-telemetry';
import { parseAndValidateVzEcosystemUrl } from '@/lib/vz-desk-url-ingest';
import {
  analyzeVzMirrorExtensionCompatibility,
  inspectVzUploadBuffer,
  isVzEcosystemFileName,
  isWrappedVzZipFileName,
  MAX_VZ_CLIENT_INSPECT_BYTES,
  wrapVzFileAsZip,
  type VzPackageInspectionResult,
} from '@/lib/vz-package-guard';
import { useApp } from './AppProviders';
import { MirrorPickerModal } from './MirrorPickerModal';
import { UploadProgressPanel } from './UploadProgressPanel';
import { VzPackageGuardBanner } from './VzPackageGuardBanner';

interface UploadOutcome {
  hostId: string;
  hostName: string;
  ok: boolean;
  url?: string;
  latencyMs?: number;
  error?: string;
}

interface ManualMirrorRow {
  id: string;
  url: string;
}

const API_KEYS_STORAGE_KEY = 'vzshares_host_api_keys';
const QUICK_GRID_BASE_COUNT = 12;
const MAX_PARALLEL_SELECT = 20;

export function UploadWorkbench({ initialBundles }: { initialBundles: PublicShareBundle[] }) {
  const { t, setLegalModal } = useApp();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const activeTransitUploadIdRef = useRef<string | null>(null);

  const [mode, setMode] = useState<'file' | 'links' | 'vzlink'>('file');
  const [bundles, setBundles] = useState<PublicShareBundle[]>(initialBundles);

  // File upload mode state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [activeProfileId, setActiveProfileId] = useState<string>('cepat-anonim');
  const [selectedHostIds, setSelectedHostIds] = useState<string[]>(
    UPLOAD_PROFILES[0].hostIds
  );
  const [pickerModalOpen, setPickerModalOpen] = useState(false);
  const [vzInspecting, setVzInspecting] = useState(false);
  const [vzInspection, setVzInspection] = useState<VzPackageInspectionResult | null>(null);
  const [wrapVzZipManualOverride, setWrapVzZipManualOverride] = useState<boolean | null>(null);
  const vzInspectSeqRef = useRef(0);
  const handleFilePickedRef = useRef<(file: File | null) => void>(() => {});

  // VZ Desk share link ingestion state
  const [vzLinkUrl, setVzLinkUrl] = useState('');
  const [vzLinkInspecting, setVzLinkInspecting] = useState(false);
  const [vzLinkInspection, setVzLinkInspection] = useState<VzPackageInspectionResult | null>(null);
  const [vzLinkMeta, setVzLinkMeta] = useState<{
    canonicalSourceUrl: string;
    sourceLabel: string;
    fileName: string;
    fileSizeBytes: number;
    wrappedFileName: string;
    wrappedSizeBytes: number;
  } | null>(null);
  const [vzLinkInspectError, setVzLinkInspectError] = useState<string | null>(null);
  const [vzLinkIncludeSource, setVzLinkIncludeSource] = useState(true);
  const [vzLinkDownloading, setVzLinkDownloading] = useState(false);
  const vzLinkSeqRef = useRef(0);
  const vzLinkDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inspectVzLinkRef = useRef<(rawUrl: string) => void>(() => {});

  // Manual links mode state
  const [manualRows, setManualRows] = useState<ManualMirrorRow[]>([
    { id: 'r1', url: '' },
    { id: 'r2', url: '' },
  ]);
  const [manualFileName, setManualFileName] = useState('');
  const [manualSizeMB, setManualSizeMB] = useState('');
  const [verifyBeforeSave, setVerifyBeforeSave] = useState(true);

  // Shared bundle options & VZ RTC-style privacy controls
  const [title, setTitle] = useState('');
  const [privacyPreset, setPrivacyPreset] = useState<SharePrivacyPreset>('public_unlocked');
  const [password, setPassword] = useState('');
  const [expiresInDays, setExpiresInDays] = useState<string>('30');
  const [notes, setNotes] = useState('');
  const [customSlug, setCustomSlug] = useState('');
  const [accessMode, setAccessMode] = useState<'open' | 'sso_only' | 'allowlist'>('open');
  const [allowedEmailsText, setAllowedEmailsText] = useState('');
  const [requireKey, setRequireKey] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  // Execution & result state
  const [submitting, setSubmitting] = useState(false);
  const [uploadProgressPct, setUploadProgressPct] = useState<number | null>(null);
  const [uploadStageText, setUploadStageText] = useState<string | null>(null);
  const [hostTelemetries, setHostTelemetries] = useState<HostUploadTelemetry[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdBundle, setCreatedBundle] = useState<PublicShareBundle | null>(null);
  const [uploadOutcomes, setUploadOutcomes] = useState<UploadOutcome[] | null>(null);
  const [exportFormat, setExportFormat] = useState<ExportFormat>('bundle');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const hostTelemetriesRef = useRef<HostUploadTelemetry[]>([]);

  const [savedApiKeys, setSavedApiKeys] = useState<Record<string, string>>({});

  const [deviceHints, setDeviceHints] = useState<AdaptiveDeviceHints>({
    deviceMemoryGb: null,
    hardwareConcurrency: null,
    viewportWidth: null,
    userAgent: '',
    storageAvailableBytes: null,
  });

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      try {
        const raw = localStorage.getItem(API_KEYS_STORAGE_KEY);
        if (raw) setSavedApiKeys(JSON.parse(raw) as Record<string, string>);
      } catch {
        // ignore
      }

      const nav =
        typeof navigator !== 'undefined'
          ? (navigator as Navigator & { deviceMemory?: number })
          : undefined;
      setDeviceHints((prev) => ({
        ...prev,
        deviceMemoryGb: typeof nav?.deviceMemory === 'number' ? nav.deviceMemory : null,
        hardwareConcurrency:
          typeof nav?.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null,
        viewportWidth: typeof window !== 'undefined' ? window.innerWidth : null,
        userAgent: typeof nav?.userAgent === 'string' ? nav.userAgent : '',
      }));
    });

    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      navigator.storage
        .estimate()
        .then((est) => {
          if (!active) return;
          if (typeof est.quota === 'number' && typeof est.usage === 'number') {
            const avail = Math.max(0, est.quota - est.usage);
            setDeviceHints((prev) => ({ ...prev, storageAvailableBytes: avail }));
          }
        })
        .catch(() => {
          // ignore unsupported storage estimate
        });
    }

    return () => {
      active = false;
    };
  }, []);

  const vzMirrorCompat = useMemo(
    () => analyzeVzMirrorExtensionCompatibility(selectedHostIds),
    [selectedHostIds]
  );

  const activeVzInspection = mode === 'vzlink' ? vzLinkInspection : vzInspection;

  const wrapVzAsZip = useMemo(() => {
    if (!activeVzInspection?.isVzFile || activeVzInspection.isWrappedZip) return false;
    return wrapVzZipManualOverride ?? vzMirrorCompat.recommendZipWrap;
  }, [activeVzInspection, wrapVzZipManualOverride, vzMirrorCompat.recommendZipWrap]);

  const activeSubjectSizeBytes = useMemo(() => {
    if (mode === 'vzlink') {
      if (!vzLinkMeta) return 0;
      return wrapVzAsZip ? vzLinkMeta.wrappedSizeBytes : vzLinkMeta.fileSizeBytes;
    }
    return selectedFile?.size ?? 0;
  }, [mode, vzLinkMeta, wrapVzAsZip, selectedFile]);

  const executionPlan = useMemo(
    () =>
      planUploadExecution({
        fileSizeBytes: activeSubjectSizeBytes,
        selectedHostIds,
        deviceHints,
      }),
    [activeSubjectSizeBytes, selectedHostIds, deviceHints]
  );

  const vzUploadBlocked = Boolean(
    activeVzInspection?.isVzFile && !activeVzInspection.allowedToUpload
  );

  // Quick grid always displays top 12 popular direct connectors + any extra selected hosts from modal
  const quickGridHosts = useMemo(() => {
    const base = LIVE_CONNECTOR_HOSTS.slice(0, QUICK_GRID_BASE_COUNT);
    const baseIds = new Set(base.map((h) => h.id));
    const extras = selectedHostIds
      .filter((id) => !baseIds.has(id))
      .map((id) => HOST_MAP[id])
      .filter((h): h is MirrorHost => Boolean(h && h.liveConnector));
    return [...base, ...extras];
  }, [selectedHostIds]);

  const isLockedPreset =
    privacyPreset === 'public_locked' || privacyPreset === 'stealth_locked';

  const normalizedAllowedEmails = useMemo(
    () => normalizeAllowedEmails(allowedEmailsText),
    [allowedEmailsText]
  );

  const effectiveAccessMode: ShareAccessMode = useMemo(() => {
    if (accessMode === 'allowlist') return 'allowlist';
    if (accessMode === 'sso_only') return 'sso_only';
    return isLockedPreset ? 'pin' : 'open';
  }, [accessMode, isLockedPreset]);

  const directCorsSelectedCount = useMemo(
    () => selectedHostIds.filter((id) => Boolean(HOST_MAP[id]?.directBrowserCors)).length,
    [selectedHostIds]
  );

  const prependPublicBundleIfVisible = (created: PublicShareBundle) => {
    if ((created.visibility ?? 'public') === 'public') {
      setBundles((prev) => [created, ...prev.filter((b) => b.slug !== created.slug)]);
    }
  };

  const resetSharedPrivacyFields = () => {
    setTitle('');
    setPassword('');
    setNotes('');
    setCustomSlug('');
    setAllowedEmailsText('');
    setRequireKey(false);
    setAccessMode('open');
    setPrivacyPreset('public_unlocked');
    setAdvancedOpen(false);
  };

  const handleSelectProfile = (profileId: string) => {
    const profile = UPLOAD_PROFILES.find((p) => p.id === profileId);
    if (!profile) return;
    setActiveProfileId(profileId);
    setSelectedHostIds(profile.hostIds);
    setErrorMsg(null);
  };

  const toggleHost = (hostId: string) => {
    setActiveProfileId('custom');
    setSelectedHostIds((prev) => {
      if (prev.includes(hostId)) {
        return prev.filter((id) => id !== hostId);
      }
      if (prev.length >= MAX_PARALLEL_SELECT) return prev;
      return [...prev, hostId];
    });
    setErrorMsg(null);
  };

  const replaceSelection = (hostIds: string[]) => {
    setActiveProfileId('custom');
    setSelectedHostIds(Array.from(new Set(hostIds)).slice(0, MAX_PARALLEL_SELECT));
    setErrorMsg(null);
  };

  const handleDropIncompatibleHosts = () => {
    if (executionPlan.compatibleHostIds.length === 0) return;
    setActiveProfileId('custom');
    setSelectedHostIds(executionPlan.compatibleHostIds);
    setErrorMsg(null);
  };

  const handleUseManualLinkFromModal = (host: MirrorHost) => {
    setPickerModalOpen(false);
    setMode('links');
    setManualRows((prev) => {
      const hasEmpty = prev.some((r) => !r.url.trim());
      if (hasEmpty) {
        return prev.map((r, i) =>
          !r.url.trim() && i === prev.findIndex((x) => !x.url.trim())
            ? { ...r, url: `https://${host.domain}/` }
            : r
        );
      }
      return [...prev, { id: `r-${Date.now()}`, url: `https://${host.domain}/` }];
    });
  };

  const handleFilePicked = (file: File | null) => {
    if (!file) return;
    setSelectedFile(file);
    setVzInspection(null);
    setWrapVzZipManualOverride(null);
    if (!title.trim()) {
      setTitle(file.name.replace(/\.[^.]+$/, ''));
    }
    setErrorMsg(null);

    const lowerName = file.name.toLowerCase();
    const shouldInspect =
      isVzEcosystemFileName(lowerName) ||
      isWrappedVzZipFileName(lowerName) ||
      (lowerName.endsWith('.zip') && file.size <= MAX_VZ_CLIENT_INSPECT_BYTES);

    if (!shouldInspect) {
      setVzInspecting(false);
      return;
    }

    const seq = ++vzInspectSeqRef.current;
    setVzInspecting(true);

    void (async () => {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (seq !== vzInspectSeqRef.current) return;
        const localInspection = await inspectVzUploadBuffer(bytes, file.name);
        if (seq !== vzInspectSeqRef.current) return;

        setVzInspection(localInspection);
        if (localInspection.isVzFile && localInspection.title) {
          setTitle((prev) => (prev.trim() ? prev : localInspection.title || prev));
        }

        // Cross-check live VZ Desk 6-matrix permissions when a document ID is present
        if (localInspection.isVzFile && localInspection.sourceDocId) {
          try {
            const res = await fetch('/api/v1/vz-package/inspect', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ inspection: localInspection }),
            });
            if (res.ok && seq === vzInspectSeqRef.current) {
              const data = (await res.json()) as { inspection?: VzPackageInspectionResult };
              if (data.inspection) {
                setVzInspection(data.inspection);
              }
            }
          } catch {
            // Keep local embedded package verification result
          }
        }
      } catch {
        if (seq === vzInspectSeqRef.current) {
          setVzInspection(null);
        }
      } finally {
        if (seq === vzInspectSeqRef.current) {
          setVzInspecting(false);
        }
      }
    })();
  };

  const inspectVzLink = async (rawUrl: string) => {
    const trimmed = rawUrl.trim();
    if (vzLinkDebounceRef.current) {
      clearTimeout(vzLinkDebounceRef.current);
      vzLinkDebounceRef.current = null;
    }

    if (!trimmed) {
      vzLinkSeqRef.current += 1;
      setVzLinkInspecting(false);
      setVzLinkInspection(null);
      setVzLinkMeta(null);
      setVzLinkInspectError(null);
      return;
    }

    // Immediate client-side domain allowlist check before hitting server
    const quickCheck = parseAndValidateVzEcosystemUrl(trimmed);
    if (!quickCheck.valid) {
      vzLinkSeqRef.current += 1;
      setVzLinkInspecting(false);
      setVzLinkInspection(null);
      setVzLinkMeta(null);
      setVzLinkInspectError(
        quickCheck.reason ||
          t(
            'Hanya tautan HTTPS dari ekosistem VZ Desk / VZ Library (*.vz.gay) yang diizinkan.',
            'Only HTTPS URLs from the VZ Desk / VZ Library (*.vz.gay) ecosystem are permitted.'
          )
      );
      return;
    }

    const seq = ++vzLinkSeqRef.current;
    setVzLinkInspecting(true);
    setVzLinkInspectError(null);
    setVzLinkMeta(null);

    try {
      const res = await fetch('/api/v1/vz-package/from-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed, action: 'inspect' }),
      });
      if (seq !== vzLinkSeqRef.current) return;

      const data = (await res.json()) as {
        inspection?: VzPackageInspectionResult;
        canonicalSourceUrl?: string;
        sourceLabel?: string;
        fileName?: string;
        fileSizeBytes?: number;
        wrappedFileName?: string;
        wrappedSizeBytes?: number;
        error?: string;
      };

      if (!res.ok) {
        setVzLinkInspection(data.inspection ?? null);
        setVzLinkMeta(null);
        setVzLinkInspectError(
          data.error ||
            t(
              'Tautan VZ Desk tidak lolos pemeriksaan izin atau tidak ditemukan.',
              'VZ Desk link failed permission checks or could not be found.'
            )
        );
        return;
      }

      setVzLinkInspection(data.inspection ?? null);
      if (data.fileName && typeof data.fileSizeBytes === 'number') {
        setVzLinkMeta({
          canonicalSourceUrl: data.canonicalSourceUrl || trimmed,
          sourceLabel: data.sourceLabel || 'VZ Desk',
          fileName: data.fileName,
          fileSizeBytes: data.fileSizeBytes,
          wrappedFileName: data.wrappedFileName || `${data.fileName}.zip`,
          wrappedSizeBytes: data.wrappedSizeBytes ?? data.fileSizeBytes,
        });
      }
      if (data.inspection?.title) {
        setTitle((prev) => (prev.trim() ? prev : data.inspection?.title || prev));
      }
      setWrapVzZipManualOverride(null);
    } catch {
      if (seq === vzLinkSeqRef.current) {
        setVzLinkInspection(null);
        setVzLinkMeta(null);
        setVzLinkInspectError(
          t(
            'Gagal menghubungi server untuk memeriksa tautan VZ Desk.',
            'Failed to reach server while inspecting VZ Desk link.'
          )
        );
      }
    } finally {
      if (seq === vzLinkSeqRef.current) {
        setVzLinkInspecting(false);
      }
    }
  };

  const handleVzLinkInputChange = (val: string) => {
    setVzLinkUrl(val);
    setErrorMsg(null);
    setVzLinkInspectError(null);
    if (vzLinkDebounceRef.current) {
      clearTimeout(vzLinkDebounceRef.current);
      vzLinkDebounceRef.current = null;
    }
    const trimmed = val.trim();
    if (!trimmed) {
      vzLinkSeqRef.current += 1;
      setVzLinkInspection(null);
      setVzLinkMeta(null);
      setVzLinkInspecting(false);
      return;
    }
    if (/^https?:\/\/[^/\s]+\.[^/\s]+/i.test(trimmed)) {
      vzLinkDebounceRef.current = setTimeout(() => {
        void inspectVzLink(trimmed);
      }, 450);
    }
  };

  const handlePasteVzLink = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip && clip.trim()) {
        const clean = clip.trim();
        setVzLinkUrl(clean);
        setErrorMsg(null);
        void inspectVzLink(clean);
      }
    } catch {
      setErrorMsg(
        t(
          'Akses papan klip ditolak browser — tempel URL secara manual (Ctrl+V).',
          'Clipboard access was denied — please paste the URL manually.'
        )
      );
    }
  };

  const handleDownloadVzPackageFromUrl = async () => {
    const trimmed = vzLinkUrl.trim();
    if (!trimmed || vzLinkDownloading || vzUploadBlocked) return;
    setVzLinkDownloading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/v1/vz-package/from-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: trimmed,
          action: 'download',
          wrapVzZip: wrapVzAsZip,
        }),
      });
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        setErrorMsg(
          errJson.error || t('Gagal mengunduh paket .vz* dari tautan ini.', 'Failed to download .vz* package from this link.')
        );
        return;
      }
      const blob = await res.blob();
      const targetName = wrapVzAsZip
        ? vzLinkMeta?.wrappedFileName || 'dokumen-vz.vzdoc.zip'
        : vzLinkMeta?.fileName || 'dokumen-vz.vzdoc';
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = targetName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    } catch {
      setErrorMsg(t('Gangguan jaringan saat mengunduh paket .vz*.', 'Network error while downloading .vz* package.'));
    } finally {
      setVzLinkDownloading(false);
    }
  };

  useEffect(() => {
    handleFilePickedRef.current = handleFilePicked;
    inspectVzLinkRef.current = (u: string) => void inspectVzLink(u);
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const hostParam = params.get('host');
    const modeParam = params.get('mode');
    const shareTargetId = params.get('shareTarget');

    Promise.resolve().then(async () => {
      if (!active) return;

      if (modeParam === 'links' || modeParam === 'file' || modeParam === 'vzlink') {
        setMode(modeParam);
      }

      if (hostParam && HOST_MAP[hostParam]) {
        const targetHost = HOST_MAP[hostParam];
        if (targetHost.liveConnector) {
          setMode('file');
          setActiveProfileId('custom');
          setSelectedHostIds((prev) =>
            Array.from(new Set([targetHost.id, ...prev])).slice(0, MAX_PARALLEL_SELECT)
          );
        } else {
          setMode('links');
          setManualRows((prev) => {
            const firstEmpty = prev.findIndex((r) => !r.url.trim());
            if (firstEmpty >= 0) {
              return prev.map((r, i) =>
                i === firstEmpty ? { ...r, url: `https://${targetHost.domain}/` } : r
              );
            }
            return [{ id: `r-${Date.now()}`, url: `https://${targetHost.domain}/` }, ...prev];
          });
        }
      }

      if (shareTargetId && 'indexedDB' in window) {
        try {
          const payload = await new Promise<{
            id: string;
            title?: string;
            text?: string;
            url?: string;
            files?: Array<{
              name: string;
              type: string;
              lastModified: number;
              buffer: ArrayBuffer;
            }>;
          } | null>((resolve) => {
            const openReq = window.indexedDB.open('vzshares-pwa-share', 1);
            openReq.onupgradeneeded = () => {
              const db = openReq.result;
              if (!db.objectStoreNames.contains('pending_shares')) {
                db.createObjectStore('pending_shares', { keyPath: 'id' });
              }
            };
            openReq.onsuccess = () => {
              const db = openReq.result;
              const tx = db.transaction('pending_shares', 'readwrite');
              const store = tx.objectStore('pending_shares');
              const getReq = store.get(shareTargetId);
              getReq.onsuccess = () => {
                const record = getReq.result ?? null;
                if (record) store.delete(shareTargetId);
                resolve(record);
              };
              getReq.onerror = () => resolve(null);
              tx.oncomplete = () => db.close();
            };
            openReq.onerror = () => resolve(null);
          });

          if (active && payload) {
            if (payload.title) setTitle(payload.title);
            if (payload.files && payload.files.length > 0) {
              const first = payload.files[0];
              const reconstructed = new File([first.buffer], first.name, {
                type: first.type || 'application/octet-stream',
                lastModified: first.lastModified || Date.now(),
              });
              setMode('file');
              handleFilePickedRef.current(reconstructed);
            } else if (payload.url || payload.text) {
              const sharedText = payload.url || payload.text || '';
              const urlMatch = sharedText.match(/https?:\/\/[^\s]+/i);
              if (urlMatch) {
                const candidate = urlMatch[0];
                if (parseAndValidateVzEcosystemUrl(candidate).valid) {
                  setMode('vzlink');
                  setVzLinkUrl(candidate);
                  inspectVzLinkRef.current(candidate);
                } else {
                  setMode('links');
                  setManualRows((prev) => [{ id: `r-${Date.now()}`, url: candidate }, ...prev.slice(1)]);
                }
              } else {
                setNotes(sharedText);
              }
            }
          }
        } catch {
          // Ignore malformed share target payload
        }
        window.history.replaceState(null, '', window.location.pathname);
      }
    });

    const navWin = window as Window & {
      launchQueue?: {
        setConsumer: (
          consumer: (launchParams: {
            files?: Array<{ getFile: () => Promise<File> }>;
          }) => void
        ) => void;
      };
    };

    navWin.launchQueue?.setConsumer((launchParams) => {
      const firstHandle = launchParams.files?.[0];
      if (!firstHandle) return;
      firstHandle
        .getFile()
        .then((file) => {
          if (!active) return;
          setMode('file');
          handleFilePickedRef.current(file);
        })
        .catch(() => {});
    });

    return () => {
      active = false;
    };
  }, []);

  const addManualRow = () => {
    setManualRows((prev) => [...prev, { id: `r-${Date.now()}-${prev.length}`, url: '' }]);
  };

  const updateManualRow = (id: string, url: string) => {
    setManualRows((prev) => prev.map((r) => (r.id === id ? { ...r, url } : r)));
  };

  const removeManualRow = (id: string) => {
    setManualRows((prev) => (prev.length <= 1 ? prev : prev.filter((r) => r.id !== id)));
  };

  const handleCopyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // fallback ignored
    }
  };

  const handleCancelUpload = async () => {
    abortControllerRef.current?.abort();
    const activeTransitId = activeTransitUploadIdRef.current;
    if (activeTransitId) {
      activeTransitUploadIdRef.current = null;
      await fetch(`/api/v1/uploads/transit?uploadId=${encodeURIComponent(activeTransitId)}`, {
        method: 'DELETE',
      }).catch(() => {});
    }
  };

  const updateHostTelemetry = (
    hostIds: string[],
    updater: (prev: HostUploadTelemetry) => HostUploadTelemetry
  ) => {
    const idSet = new Set(hostIds);
    const next = hostTelemetriesRef.current.map((item) =>
      idSet.has(item.hostId) ? updater(item) : item
    );
    hostTelemetriesRef.current = next;
    setHostTelemetries(next);
    const snap = buildAggregateTransferSnapshot(next);
    setUploadProgressPct(snap.percent);
  };

  async function runChunkedTransitForHosts(params: {
    file: File;
    hostIds: string[];
    chunkSize: number;
    signal: AbortSignal;
    createBundleOnServer: boolean;
  }): Promise<{
    bundle?: PublicShareBundle;
    outcomes: UploadOutcome[];
    error?: string;
  }> {
    const totalChunks = Math.ceil(params.file.size / params.chunkSize);
    const hostLabels = params.hostIds.map((id) => HOST_MAP[id]?.name ?? id);
    const targetNamesPreview =
      hostLabels.slice(0, 3).join(', ') + (hostLabels.length > 3 ? ` +${hostLabels.length - 3}` : '');

    setUploadStageText(
      t(
        `Menghitung sidik jari SHA-256 berkas untuk deduplikasi 1-berkas R2...`,
        `Computing SHA-256 fingerprint for single-file R2 deduplication...`
      )
    );

    const contentSha256 = await computeFileSha256Streaming(params.file, undefined, params.signal);

    setUploadStageText(
      t(
        `Menyiapkan transit 1-berkas R2 untuk ${targetNamesPreview}...`,
        `Preparing single-file R2 transit for ${targetNamesPreview}...`
      )
    );

    const initRes = await fetch('/api/v1/uploads/transit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: params.signal,
      body: JSON.stringify({
        fileName: params.file.name,
        mimeType: params.file.type || 'application/octet-stream',
        totalSize: params.file.size,
        chunkSize: params.chunkSize,
        totalChunks,
        targetHosts: params.hostIds,
        contentSha256,
      }),
    });

    const safeParseJson = <T,>(rawText: string): T | null => {
      if (!rawText || !rawText.trim()) return null;
      try {
        return JSON.parse(rawText) as T;
      } catch {
        return null;
      }
    };

    const initText = await initRes.text().catch(() => '');
    const initData = safeParseJson<{
      uploadId?: string;
      chunkSize?: number;
      totalChunks?: number;
      deduplicated?: boolean;
      error?: string;
    }>(initText) ?? {};
    if (!initRes.ok || !initData.uploadId) {
      return {
        outcomes: [],
        error:
          initData.error ||
          t(
            `Gagal memulai unggahan bertahap (HTTP ${initRes.status}).`,
            `Failed to initialize chunked upload (HTTP ${initRes.status}).`
          ),
      };
    }

    const uploadId = initData.uploadId;
    const effectiveChunkSize = initData.chunkSize || params.chunkSize;
    const effectiveTotal = initData.totalChunks || totalChunks;
    const isDeduplicated = Boolean(initData.deduplicated);
    activeTransitUploadIdRef.current = uploadId;

    const transitStartedAt = Date.now();
    let lastSampleAt = transitStartedAt;
    let lastSampleBytes = 0;
    let smoothedBps: number | null = null;
    let completedBytes = 0;

    updateHostTelemetry(params.hostIds, (h) => ({
      ...h,
      route: 'r2_multipart_transit',
      status: isDeduplicated ? 'distributing' : 'uploading',
      startedAtMs: transitStartedAt,
      totalParts: effectiveTotal,
      partIndex: isDeduplicated ? effectiveTotal : 1,
      loadedBytes: isDeduplicated ? params.file.size : 0,
      remainingBytes: isDeduplicated ? 0 : params.file.size,
      percent: isDeduplicated ? 95 : 0,
    }));

    try {
      if (isDeduplicated) {
        setUploadStageText(
          t(
            `Deduplikasi SHA-256 cocok — memakai 1 berkas R2 tanpa unggah ulang...`,
            `SHA-256 deduplication hit — reusing single R2 file without re-uploading...`
          )
        );
      } else {
        for (let i = 0; i < effectiveTotal; i += 1) {
          if (params.signal.aborted) {
            throw new DOMException('Unggahan dibatalkan.', 'AbortError');
          }
          const start = i * effectiveChunkSize;
          const slice = params.file.slice(start, Math.min(params.file.size, start + effectiveChunkSize));
          const chunkSha256 = await sha256HexOfBuffer(await slice.arrayBuffer());

          setUploadStageText(
            t(
              `Mengunggah bagian ${i + 1}/${effectiveTotal} (terverifikasi SHA-256) untuk ${targetNamesPreview}...`,
              `Uploading part ${i + 1}/${effectiveTotal} (SHA-256 verified) for ${targetNamesPreview}...`
            )
          );

          // 1 automatic retry per chunk to tolerate transient network hiccups
          let putOk = false;
          for (let attempt = 0; attempt < 2; attempt += 1) {
            const putRes = await sendBrowserUploadXhr({
              method: 'PUT',
              url: `/api/v1/uploads/transit?uploadId=${encodeURIComponent(uploadId)}&chunkIndex=${i}`,
              headers: {
                'Content-Type': 'application/octet-stream',
                'X-Chunk-Sha256': chunkSha256,
              },
              body: slice,
              signal: params.signal,
              onProgress: (chunkLoaded) => {
                const now = Date.now();
                const loadedBytes = Math.min(params.file.size, completedBytes + chunkLoaded);
                const deltaMs = now - lastSampleAt;
                const deltaBytes = loadedBytes - lastSampleBytes;
                const stats = computeSpeedAndEta({
                  loadedBytes,
                  totalBytes: params.file.size,
                  elapsedMs: now - transitStartedAt,
                  deltaBytes: deltaMs >= 180 ? deltaBytes : undefined,
                  deltaMs: deltaMs >= 180 ? deltaMs : undefined,
                  previousBps: smoothedBps,
                });
                if (deltaMs >= 180) {
                  lastSampleAt = now;
                  lastSampleBytes = loadedBytes;
                  smoothedBps = stats.bytesPerSecond;
                }
                updateHostTelemetry(params.hostIds, (h) => ({
                  ...h,
                  status: 'uploading',
                  loadedBytes: stats.loadedBytes,
                  totalBytes: stats.totalBytes,
                  remainingBytes: stats.remainingBytes,
                  percent: Math.min(95, stats.percent),
                  bytesPerSecond: stats.bytesPerSecond,
                  etaSeconds: stats.etaSeconds,
                  partIndex: i + 1,
                  totalParts: effectiveTotal,
                }));
              },
            });
            if (putRes.ok) {
              putOk = true;
              break;
            }
            if (putRes.status >= 400 && putRes.status < 500) break;
          }

          if (!putOk) {
            await fetch(`/api/v1/uploads/transit?uploadId=${encodeURIComponent(uploadId)}`, {
              method: 'DELETE',
            }).catch(() => {});
            updateHostTelemetry(params.hostIds, (h) => ({
              ...h,
              status: 'failed',
              error: t(
                `Gagal pada bagian ${i + 1}/${effectiveTotal}`,
                `Failed on part ${i + 1}/${effectiveTotal}`
              ),
            }));
            return {
              outcomes: [],
              error: t(
                `Gagal mengunggah bagian ${i + 1} dari ${effectiveTotal}.`,
                `Failed while uploading part ${i + 1} of ${effectiveTotal}.`
              ),
            };
          }

          completedBytes = Math.min(params.file.size, completedBytes + slice.size);
          const now = Date.now();
          const stats = computeSpeedAndEta({
            loadedBytes: completedBytes,
            totalBytes: params.file.size,
            elapsedMs: now - transitStartedAt,
            previousBps: smoothedBps,
          });
          smoothedBps = stats.bytesPerSecond;
          updateHostTelemetry(params.hostIds, (h) => ({
            ...h,
            status: 'uploading',
            loadedBytes: stats.loadedBytes,
            totalBytes: stats.totalBytes,
            remainingBytes: stats.remainingBytes,
            percent: Math.min(95, stats.percent),
            bytesPerSecond: stats.bytesPerSecond,
            etaSeconds: stats.etaSeconds,
            partIndex: i + 1,
            totalParts: effectiveTotal,
          }));
        }
      }

      setUploadStageText(
        t(
          `Menyebarkan paralel ke ${targetNamesPreview}...`,
          `Distributing in parallel to ${targetNamesPreview}...`
        )
      );
      updateHostTelemetry(params.hostIds, (h) => ({
        ...h,
        status: 'distributing',
        loadedBytes: params.file.size,
        remainingBytes: 0,
        percent: 96,
        bytesPerSecond: null,
        etaSeconds: null,
      }));

      const completeRes = await fetch('/api/v1/uploads/transit/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: params.signal,
        body: JSON.stringify({
          uploadId,
          slug: customSlug.trim() || undefined,
          title: title.trim() || params.file.name,
          password: isLockedPreset && password.trim() ? password.trim() : undefined,
          privacyPreset,
          accessMode: effectiveAccessMode,
          allowedEmails: accessMode === 'allowlist' ? normalizedAllowedEmails : undefined,
          requireKey,
          expiresInDays: expiresInDays !== '0' ? Number(expiresInDays) : null,
          notes: notes.trim() || undefined,
          apiKeys: Object.keys(savedApiKeys).length > 0 ? savedApiKeys : undefined,
        }),
      });
      activeTransitUploadIdRef.current = null;

      const completeText = await completeRes.text().catch(() => '');
      const data =
        safeParseJson<{
          bundle?: PublicShareBundle;
          outcomes?: UploadOutcome[];
          error?: string;
        }>(completeText) ?? {};

      if (data.outcomes) {
        const outcomeMap = new Map(data.outcomes.map((o) => [o.hostId, o]));
        updateHostTelemetry(params.hostIds, (h) => {
          const matched = outcomeMap.get(h.hostId);
          if (!matched) return h;
          return matched.ok
            ? {
                ...h,
                status: 'completed',
                loadedBytes: h.totalBytes,
                remainingBytes: 0,
                percent: 100,
                latencyMs: matched.latencyMs,
                url: matched.url,
              }
            : {
                ...h,
                status: 'failed',
                error: matched.error,
              };
        });
      }
      setUploadProgressPct(100);
      const fallbackError = completeRes.ok
        ? undefined
        : data.error ||
          (completeRes.status === 503 || completeRes.status === 502 || completeRes.status === 524
            ? t(
                `Server fan-out melampaui batas waktu atau sumber daya (HTTP ${completeRes.status}). Coba ulangi atau pilih mirror unggah langsung.`,
                `Fan-out server hit a timeout or resource limit (HTTP ${completeRes.status}). Please retry or choose direct-upload mirrors.`
              )
            : t(
                `Gagal menyelesaikan distribusi mirror (HTTP ${completeRes.status}).`,
                `Failed to complete mirror distribution (HTTP ${completeRes.status}).`
              ));
      return {
        bundle: params.createBundleOnServer ? data.bundle : undefined,
        outcomes: data.outcomes || [],
        error: fallbackError,
      };
    } catch (err) {
      activeTransitUploadIdRef.current = null;
      await fetch(`/api/v1/uploads/transit?uploadId=${encodeURIComponent(uploadId)}`, {
        method: 'DELETE',
      }).catch(() => {});
      throw err;
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setUploadOutcomes(null);

    if (isLockedPreset && !password.trim()) {
      setErrorMsg(
        t(
          'Mode privasi terkunci PIN wajib mengisi PIN / sandi terlebih dahulu.',
          'PIN-locked privacy mode requires entering a PIN or passphrase.'
        )
      );
      return;
    }

    if (accessMode === 'allowlist' && normalizedAllowedEmails.length === 0) {
      setErrorMsg(
        t(
          'Mode Allowlist Email membutuhkan minimal satu alamat email yang valid.',
          'Email allowlist mode requires at least one valid email address.'
        )
      );
      return;
    }

    if (mode === 'file') {
      if (!selectedFile) {
        setErrorMsg(
          t(
            'Pilih berkas terlebih dahulu untuk disebarkan ke mirror.',
            'Please choose a file first to fan out across mirrors.'
          )
        );
        return;
      }
      if (selectedHostIds.length === 0) {
        setErrorMsg(t('Pilih minimal satu mirror tujuan.', 'Select at least one target mirror.'));
        return;
      }
      if (vzInspecting) {
        setErrorMsg(
          t(
            'Tunggu sebentar hingga pemeriksaan berkas VZ Desk (.vz*) selesai.',
            'Please wait until the VZ Desk (.vz*) inspection finishes.'
          )
        );
        return;
      }
      if (vzUploadBlocked) {
        const firstReason = vzInspection?.violations[0];
        setErrorMsg(
          firstReason
            ? t(firstReason.messageId, firstReason.messageEn)
            : t(
                'Unggahan berkas VZ Desk (.vz*) diblokir oleh matriks perlindungan 6-izin.',
                'Uploading this VZ Desk (.vz*) file is blocked by its 6-permission protection matrix.'
              )
        );
        return;
      }
      if (!executionPlan.allowed) {
        setErrorMsg(
          executionPlan.errorMessage ||
            t('Ukuran berkas melebihi batas mirror yang dipilih.', 'File size exceeds the selected mirrors limit.')
        );
        return;
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;
      setSubmitting(true);
      setUploadProgressPct(0);
      setUploadStageText(null);

      try {
        // Wrap `.vz*` into `.vz*.zip` before dispatch when enabled for strict-extension mirrors
        let fileToUpload: File = selectedFile;
        if (wrapVzAsZip && vzInspection?.isVzFile && !vzInspection.isWrappedZip) {
          setUploadStageText(
            t('Mengemas berkas .vz* ke format .vz*.zip...', 'Wrapping .vz* package into .vz*.zip...')
          );
          const rawBytes = new Uint8Array(await selectedFile.arrayBuffer());
          const wrapped = wrapVzFileAsZip(rawBytes, selectedFile.name);
          const wrappedCopy = new Uint8Array(wrapped.bytes.byteLength);
          wrappedCopy.set(wrapped.bytes);
          fileToUpload = new File([wrappedCopy.buffer], wrapped.fileName, {
            type: wrapped.mimeType,
          });
        }

        const initialTelemetry = createInitialHostTelemetryList({
          selectedHostIds,
          directBrowserHostIds:
            executionPlan.strategy === 'direct_browser' || executionPlan.strategy === 'hybrid_split'
              ? executionPlan.directBrowserHostIds
              : [],
          defaultRelayRoute:
            fileToUpload.size <= DIRECT_WORKER_MAX_BYTES ? 'direct_server' : 'r2_multipart_transit',
          hostNameResolver: (id) => HOST_MAP[id]?.name ?? id,
          fileSizeBytes: fileToUpload.size,
        });
        hostTelemetriesRef.current = initialTelemetry;
        setHostTelemetries(initialTelemetry);

        const collectedOutcomes: UploadOutcome[] = [];
        const directSucceededMirrors: Array<{ hostId: string; hostName: string; url: string }> = [];
        const fallbackRelayHostIds: string[] = [];

        // Path A & Hybrid: Attempt zero-hop direct browser upload for CORS-capable mirrors when planned
        if (
          executionPlan.strategy === 'direct_browser' ||
          executionPlan.strategy === 'hybrid_split'
        ) {
          const directTargets = executionPlan.directBrowserHostIds;
          const directNames = directTargets.map((id) => HOST_MAP[id]?.name ?? id).join(', ');
          setUploadStageText(
            t(
              `Mengunggah langsung dari peramban ke ${directNames}...`,
              `Uploading directly from browser to ${directNames}...`
            )
          );

          const directResults = await Promise.all(
            directTargets.map(async (hostId) => {
              const host = HOST_MAP[hostId];
              const hostStartedAt = Date.now();
              let lastSampleAt = hostStartedAt;
              let lastSampleBytes = 0;
              let smoothedBps: number | null = null;

              updateHostTelemetry([hostId], (h) => ({
                ...h,
                status: 'uploading',
                startedAtMs: hostStartedAt,
              }));

              const res = await uploadDirectFromBrowser({
                hostId,
                hostName: host?.name ?? hostId,
                file: fileToUpload,
                apiKey: savedApiKeys[hostId],
                signal: controller.signal,
                onProgress: (ev) => {
                  const now = Date.now();
                  const deltaMs = now - lastSampleAt;
                  const deltaBytes = ev.loadedBytes - lastSampleBytes;
                  const stats = computeSpeedAndEta({
                    loadedBytes: ev.loadedBytes,
                    totalBytes: ev.totalBytes || fileToUpload.size,
                    elapsedMs: now - hostStartedAt,
                    deltaBytes: deltaMs >= 180 ? deltaBytes : undefined,
                    deltaMs: deltaMs >= 180 ? deltaMs : undefined,
                    previousBps: smoothedBps,
                  });
                  if (deltaMs >= 180) {
                    lastSampleAt = now;
                    lastSampleBytes = ev.loadedBytes;
                    smoothedBps = stats.bytesPerSecond;
                  }
                  updateHostTelemetry([hostId], (h) => ({
                    ...h,
                    status: ev.phase === 'finalizing' ? 'distributing' : 'uploading',
                    loadedBytes: stats.loadedBytes,
                    totalBytes: stats.totalBytes,
                    remainingBytes: stats.remainingBytes,
                    percent: ev.percent,
                    bytesPerSecond: ev.phase === 'finalizing' ? null : stats.bytesPerSecond,
                    etaSeconds: ev.phase === 'finalizing' ? null : stats.etaSeconds,
                    partIndex: ev.partIndex,
                    totalParts: ev.totalParts,
                  }));
                },
              });

              if (res.ok && res.url) {
                updateHostTelemetry([hostId], (h) => ({
                  ...h,
                  status: 'completed',
                  loadedBytes: h.totalBytes,
                  remainingBytes: 0,
                  percent: 100,
                  bytesPerSecond: null,
                  etaSeconds: 0,
                  latencyMs: res.latencyMs,
                  url: res.url,
                }));
              } else if (res.corsBlocked && fileToUpload.size <= R2_TRANSIT_MAX_BYTES) {
                updateHostTelemetry([hostId], (h) => ({
                  ...h,
                  route:
                    fileToUpload.size <= DIRECT_WORKER_MAX_BYTES
                      ? 'direct_server'
                      : 'r2_multipart_transit',
                  status: 'fallback_relay',
                  loadedBytes: 0,
                  remainingBytes: h.totalBytes,
                  percent: 0,
                  bytesPerSecond: null,
                  etaSeconds: null,
                }));
              } else {
                updateHostTelemetry([hostId], (h) => ({
                  ...h,
                  status: 'failed',
                  bytesPerSecond: null,
                  etaSeconds: null,
                  error: res.error,
                }));
              }

              return res;
            })
          );

          for (const r of directResults) {
            if (r.ok && r.url) {
              directSucceededMirrors.push({
                hostId: r.hostId,
                hostName: r.hostName,
                url: r.url,
              });
              collectedOutcomes.push({
                hostId: r.hostId,
                hostName: r.hostName,
                ok: true,
                url: r.url,
                latencyMs: r.latencyMs,
              });
            } else if (r.corsBlocked && fileToUpload.size <= R2_TRANSIT_MAX_BYTES) {
              // Seamless fallback for hosts blocked by browser CORS policy
              fallbackRelayHostIds.push(r.hostId);
            } else {
              collectedOutcomes.push({
                hostId: r.hostId,
                hostName: r.hostName,
                ok: false,
                latencyMs: r.latencyMs,
                error: r.error,
              });
            }
          }
        }

        // Collect all remaining hosts that need direct server passthrough (<= 40 MiB, 0 R2) or chunked transit (> 40 MiB)
        const remainingRelayHosts =
          executionPlan.strategy === 'direct_server' || executionPlan.strategy === 'r2_multipart_transit'
            ? selectedHostIds
            : Array.from(new Set([...executionPlan.serverRelayHostIds, ...fallbackRelayHostIds]));

        let finalBundle: PublicShareBundle | undefined;

        if (remainingRelayHosts.length > 0) {
          if (fileToUpload.size <= DIRECT_WORKER_MAX_BYTES) {
            // Direct zero-R2 single-hop parallel fan-out with real XHR upload progress
            const relayNames = remainingRelayHosts.map((id) => HOST_MAP[id]?.name ?? id);
            const relayPreview =
              relayNames.slice(0, 3).join(', ') +
              (relayNames.length > 3 ? ` +${relayNames.length - 3}` : '');
            setUploadStageText(
              t(
                `Mengunggah berkas ke relay untuk ${relayPreview}...`,
                `Uploading file to relay for ${relayPreview}...`
              )
            );

            const form = new FormData();
            form.append('file', fileToUpload);
            form.append('title', title.trim() || fileToUpload.name);
            form.append('hosts', remainingRelayHosts.join(','));
            if (customSlug.trim()) form.append('slug', customSlug.trim());
            form.append('privacyPreset', privacyPreset);
            form.append('accessMode', effectiveAccessMode);
            if (accessMode === 'allowlist' && normalizedAllowedEmails.length > 0) {
              form.append('allowedEmails', JSON.stringify(normalizedAllowedEmails));
            }
            if (requireKey) form.append('requireKey', 'true');
            if (isLockedPreset && password.trim()) form.append('password', password.trim());
            if (expiresInDays !== '0') form.append('expiresInDays', expiresInDays);
            if (notes.trim()) form.append('notes', notes.trim());
            if (Object.keys(savedApiKeys).length > 0) {
              form.append('apiKeys', JSON.stringify(savedApiKeys));
            }

            const relayStartedAt = Date.now();
            let lastSampleAt = relayStartedAt;
            let lastSampleBytes = 0;
            let smoothedBps: number | null = null;

            updateHostTelemetry(remainingRelayHosts, (h) => ({
              ...h,
              route: 'direct_server',
              status: 'uploading',
              startedAtMs: relayStartedAt,
            }));

            const xhrRes = await sendBrowserUploadXhr({
              method: 'POST',
              url: '/api/v1/shares',
              body: form,
              signal: controller.signal,
              onProgress: (loaded, total) => {
                const now = Date.now();
                const scaledLoaded =
                  total > 0 && fileToUpload.size > 0
                    ? Math.min(fileToUpload.size, Math.round((loaded / total) * fileToUpload.size))
                    : loaded;
                const deltaMs = now - lastSampleAt;
                const deltaBytes = scaledLoaded - lastSampleBytes;
                const stats = computeSpeedAndEta({
                  loadedBytes: scaledLoaded,
                  totalBytes: fileToUpload.size,
                  elapsedMs: now - relayStartedAt,
                  deltaBytes: deltaMs >= 180 ? deltaBytes : undefined,
                  deltaMs: deltaMs >= 180 ? deltaMs : undefined,
                  previousBps: smoothedBps,
                });
                if (deltaMs >= 180) {
                  lastSampleAt = now;
                  lastSampleBytes = scaledLoaded;
                  smoothedBps = stats.bytesPerSecond;
                }
                updateHostTelemetry(remainingRelayHosts, (h) => ({
                  ...h,
                  status: 'uploading',
                  loadedBytes: stats.loadedBytes,
                  totalBytes: stats.totalBytes,
                  remainingBytes: stats.remainingBytes,
                  percent: Math.min(92, stats.percent),
                  bytesPerSecond: stats.bytesPerSecond,
                  etaSeconds: stats.etaSeconds,
                }));
              },
              onUploadComplete: () => {
                setUploadStageText(
                  t(
                    `Menyebarkan paralel ke ${relayPreview}...`,
                    `Distributing in parallel to ${relayPreview}...`
                  )
                );
                updateHostTelemetry(remainingRelayHosts, (h) => ({
                  ...h,
                  status: 'distributing',
                  loadedBytes: fileToUpload.size,
                  remainingBytes: 0,
                  percent: 95,
                  bytesPerSecond: null,
                  etaSeconds: null,
                }));
              },
            });

            let data: {
              bundle?: PublicShareBundle;
              outcomes?: UploadOutcome[];
              error?: string;
            } = {};
            try {
              if (xhrRes.responseText && xhrRes.responseText.trim()) {
                data = JSON.parse(xhrRes.responseText) as typeof data;
              }
            } catch {
              data = {};
            }

            if (data.outcomes) {
              collectedOutcomes.push(...data.outcomes);
              const outcomeMap = new Map(data.outcomes.map((o) => [o.hostId, o]));
              updateHostTelemetry(remainingRelayHosts, (h) => {
                const matched = outcomeMap.get(h.hostId);
                if (!matched) return h;
                return matched.ok
                  ? {
                      ...h,
                      status: 'completed',
                      loadedBytes: h.totalBytes,
                      remainingBytes: 0,
                      percent: 100,
                      latencyMs: matched.latencyMs,
                      url: matched.url,
                    }
                  : {
                      ...h,
                      status: 'failed',
                      error: matched.error,
                    };
              });
            }
            if (xhrRes.ok && data.bundle && directSucceededMirrors.length === 0) {
              finalBundle = data.bundle;
            } else if (!xhrRes.ok && directSucceededMirrors.length === 0) {
              setUploadOutcomes(collectedOutcomes);
              const httpHint =
                xhrRes.status === 413
                  ? t(
                      'Ukuran berkas terlalu besar untuk relay langsung (HTTP 413).',
                      'File size is too large for direct relay (HTTP 413).'
                    )
                  : xhrRes.status === 502 || xhrRes.status === 503 || xhrRes.status === 524
                    ? t(
                        `Server relay mengalami batas waktu/memori saat mengunggah ke mirror (HTTP ${xhrRes.status}). Coba ulangi atau kurangi jumlah mirror sekaligus.`,
                        `Relay server hit a timeout/memory limit while uploading to mirrors (HTTP ${xhrRes.status}). Please retry or reduce parallel mirrors.`
                      )
                    : t(
                        `Gagal mengunggah ke mirror publik (HTTP ${xhrRes.status || 'network'}).`,
                        `Failed to upload to public mirrors (HTTP ${xhrRes.status || 'network'}).`
                      );
              setErrorMsg(data.error || httpHint);
              return;
            }
          } else {
            // Adaptive chunked upload (5 MiB mobile / 10 MiB desktop) -> immediate cleanup on complete
            const transitRes = await runChunkedTransitForHosts({
              file: fileToUpload,
              hostIds: remainingRelayHosts,
              chunkSize: executionPlan.chunkSizeBytes,
              signal: controller.signal,
              createBundleOnServer: directSucceededMirrors.length === 0,
            });
            if (transitRes.outcomes.length > 0) {
              collectedOutcomes.push(...transitRes.outcomes);
            }
            if (transitRes.bundle && directSucceededMirrors.length === 0) {
              finalBundle = transitRes.bundle;
            } else if (transitRes.error && directSucceededMirrors.length === 0) {
              setUploadOutcomes(collectedOutcomes);
              setErrorMsg(transitRes.error);
              return;
            }
          }
        }

        // If any browser-direct mirrors succeeded (pure direct or hybrid), register all succeeded mirror URLs into one unified bundle
        if (!finalBundle) {
          const allSucceeded = collectedOutcomes
            .filter((o) => o.ok && o.url)
            .map((o) => ({ hostId: o.hostId, hostName: o.hostName, url: o.url as string }));

          if (allSucceeded.length === 0) {
            setUploadOutcomes(collectedOutcomes);
            setErrorMsg(
              t(
                'Semua mirror tujuan menolak atau tidak dapat dijangkau saat ini. Coba pilih endpoint lain.',
                'All target mirrors rejected or could not be reached right now. Try selecting other endpoints.'
              )
            );
            return;
          }

          setUploadStageText(t('Menyusun tautan bundel...', 'Finalizing bundle link...'));
          const regRes = await fetch('/api/v1/shares', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              slug: customSlug.trim() || undefined,
              title: title.trim() || fileToUpload.name,
              fileName: fileToUpload.name,
              fileSizeBytes: fileToUpload.size,
              mimeType: fileToUpload.type || 'application/octet-stream',
              password: isLockedPreset && password.trim() ? password.trim() : undefined,
              privacyPreset,
              accessMode: effectiveAccessMode,
              allowedEmails: accessMode === 'allowlist' ? normalizedAllowedEmails : undefined,
              requireKey,
              expiresInDays: expiresInDays !== '0' ? Number(expiresInDays) : null,
              notes: notes.trim() || undefined,
              verifyNow: false,
              mirrors: allSucceeded,
            }),
          });
          const regText = await regRes.text().catch(() => '');
          let regData: { bundle?: PublicShareBundle; error?: string } = {};
          try {
            if (regText.trim()) regData = JSON.parse(regText) as typeof regData;
          } catch {
            regData = {};
          }
          if (!regRes.ok || !regData.bundle) {
            setUploadOutcomes(collectedOutcomes);
            setErrorMsg(
              regData.error ||
                t(
                  `Gagal menyimpan bundel mirror (HTTP ${regRes.status}).`,
                  `Failed to save mirror bundle (HTTP ${regRes.status}).`
                )
            );
            return;
          }
          finalBundle = regData.bundle;
        }

        setUploadOutcomes(collectedOutcomes);
        setCreatedBundle(finalBundle);
        prependPublicBundleIfVisible(finalBundle);
        setSelectedFile(null);
        setVzInspection(null);
        setWrapVzZipManualOverride(null);
        resetSharedPrivacyFields();
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          setErrorMsg(t('Unggahan dibatalkan oleh pengguna.', 'Upload cancelled by user.'));
        } else {
          const detail = err instanceof Error && err.message && err.message !== 'NETWORK_UPLOAD_ERROR'
            ? ` (${err.message})`
            : '';
          setErrorMsg(
            t(
              `Terjadi gangguan koneksi saat mengirim berkas ke server${detail}.`,
              `Connection interrupted while uploading file to server${detail}.`
            )
          );
        }
      } finally {
        abortControllerRef.current = null;
        activeTransitUploadIdRef.current = null;
        hostTelemetriesRef.current = [];
        setHostTelemetries([]);
        setSubmitting(false);
        setUploadProgressPct(null);
        setUploadStageText(null);
      }
    } else if (mode === 'vzlink') {
      const trimmedUrl = vzLinkUrl.trim();
      if (!trimmedUrl) {
        setErrorMsg(
          t(
            'Tempelkan tautan berbagi VZ Desk / VZ Library (https://docs.vz.gay/s/...).',
            'Paste a VZ Desk / VZ Library share URL (https://docs.vz.gay/s/...).'
          )
        );
        return;
      }

      const domainCheck = parseAndValidateVzEcosystemUrl(trimmedUrl);
      if (!domainCheck.valid) {
        setErrorMsg(
          domainCheck.reason ||
            t(
              'Tautan berada di luar daftar putih domain VZ Desk / VZ Library (*.vz.gay).',
              'URL is outside the VZ Desk / VZ Library (*.vz.gay) domain allowlist.'
            )
        );
        return;
      }

      if (vzLinkInspecting) {
        setErrorMsg(
          t(
            'Tunggu sebentar hingga pemeriksaan 6-izin VZ Desk selesai.',
            'Please wait until the VZ Desk 6-matrix check completes.'
          )
        );
        return;
      }

      if (vzUploadBlocked) {
        const firstReason = vzLinkInspection?.violations[0];
        setErrorMsg(
          firstReason
            ? t(firstReason.messageId, firstReason.messageEn)
            : t(
                'Tautan VZ Desk diblokir oleh matriks perlindungan 6-izin.',
                'This VZ Desk link is blocked by its 6-permission protection matrix.'
              )
        );
        return;
      }

      if (selectedHostIds.length === 0) {
        setErrorMsg(t('Pilih minimal satu mirror tujuan.', 'Select at least one target mirror.'));
        return;
      }

      if (vzLinkMeta && executionPlan.exceedsLimit) {
        setErrorMsg(
          executionPlan.errorMessage ||
            t('Ukuran paket .vz* melebihi batas mirror yang dipilih.', 'Package size exceeds selected mirror limits.')
        );
        return;
      }

      setSubmitting(true);
      setUploadProgressPct(15);
      const vzTargetSize = activeSubjectSizeBytes;
      const vzHostTelemetry = createInitialHostTelemetryList({
        selectedHostIds,
        directBrowserHostIds: [],
        defaultRelayRoute: 'direct_server',
        hostNameResolver: (id) => HOST_MAP[id]?.name ?? id,
        fileSizeBytes: vzTargetSize,
      }).map((h) => ({
        ...h,
        status: 'distributing' as const,
        loadedBytes: vzTargetSize,
        remainingBytes: 0,
        percent: 85,
      }));
      hostTelemetriesRef.current = vzHostTelemetry;
      setHostTelemetries(vzHostTelemetry);
      setUploadStageText(
        t(
          'Mengambil paket .vz* dari VZ Desk & menyebarkan paralel ke mirror...',
          'Fetching .vz* package from VZ Desk & distributing to mirrors...'
        )
      );

      try {
        const res = await fetch('/api/v1/vz-package/from-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: trimmedUrl,
            action: 'publish',
            wrapVzZip: wrapVzAsZip,
            includeSourceUrl: vzLinkIncludeSource,
            hostIds: selectedHostIds,
            slug: customSlug.trim() || undefined,
            title: title.trim() || undefined,
            password: isLockedPreset && password.trim() ? password.trim() : undefined,
            privacyPreset,
            accessMode: effectiveAccessMode,
            allowedEmails: accessMode === 'allowlist' ? normalizedAllowedEmails : undefined,
            requireKey,
            expiresInDays: expiresInDays !== '0' ? Number(expiresInDays) : null,
            notes: notes.trim() || undefined,
            apiKeys: Object.keys(savedApiKeys).length > 0 ? savedApiKeys : undefined,
          }),
        });

        const data = (await res.json()) as {
          bundle?: PublicShareBundle;
          outcomes?: UploadOutcome[];
          inspection?: VzPackageInspectionResult;
          error?: string;
        };

        if (data.outcomes) setUploadOutcomes(data.outcomes);
        if (data.inspection) setVzLinkInspection(data.inspection);

        if (!res.ok || !data.bundle) {
          setErrorMsg(
            data.error ||
              t('Gagal mengambil atau mengunggah tautan VZ Desk ke mirror.', 'Failed to ingest or upload VZ Desk link.')
          );
          return;
        }

        setCreatedBundle(data.bundle);
        prependPublicBundleIfVisible(data.bundle);
        setVzLinkUrl('');
        setVzLinkInspection(null);
        setVzLinkMeta(null);
        setVzLinkInspectError(null);
        setWrapVzZipManualOverride(null);
        resetSharedPrivacyFields();
      } catch {
        setErrorMsg(
          t(
            'Terjadi gangguan jaringan saat memproses tautan VZ Desk.',
            'Network error while processing VZ Desk link.'
          )
        );
      } finally {
        hostTelemetriesRef.current = [];
        setHostTelemetries([]);
        setSubmitting(false);
        setUploadProgressPct(null);
        setUploadStageText(null);
      }
    } else {
      const cleanedUrls = manualRows.map((r) => r.url.trim()).filter(Boolean);

      if (cleanedUrls.length === 0) {
        setErrorMsg(
          t(
            'Masukkan minimal satu tautan mirror publik (https://...).',
            'Enter at least one public mirror URL (https://...).'
          )
        );
        return;
      }

      setSubmitting(true);
      try {
        const sizeBytes =
          Number(manualSizeMB) > 0 ? Math.round(Number(manualSizeMB) * 1024 * 1024) : 0;
        const res = await fetch('/api/v1/shares', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            slug: customSlug.trim() || undefined,
            title: title.trim() || manualFileName.trim() || 'Bundel Multi-Mirror',
            fileName: manualFileName.trim() || title.trim() || 'berkas-mirror.zip',
            fileSizeBytes: sizeBytes,
            password: isLockedPreset && password.trim() ? password.trim() : undefined,
            privacyPreset,
            accessMode: effectiveAccessMode,
            allowedEmails: accessMode === 'allowlist' ? normalizedAllowedEmails : undefined,
            requireKey,
            expiresInDays: expiresInDays !== '0' ? Number(expiresInDays) : null,
            notes: notes.trim() || undefined,
            verifyNow: verifyBeforeSave,
            mirrors: cleanedUrls.map((url) => ({ url })),
          }),
        });

        const data = (await res.json()) as { bundle?: PublicShareBundle; error?: string };
        if (!res.ok || !data.bundle) {
          setErrorMsg(data.error || t('Gagal membuat bundel mirror.', 'Failed to create mirror bundle.'));
          return;
        }

        setCreatedBundle(data.bundle);
        prependPublicBundleIfVisible(data.bundle);
        setManualFileName('');
        setManualSizeMB('');
        resetSharedPrivacyFields();
        setManualRows([
          { id: 'r1', url: '' },
          { id: 'r2', url: '' },
        ]);
      } catch {
        setErrorMsg(t('Terjadi gangguan jaringan saat membuat bundel.', 'Network error while creating bundle.'));
      } finally {
        setSubmitting(false);
      }
    }
  };

  const formattedExport = useMemo(() => {
    if (!createdBundle) return '';
    return formatMirrorExports(createdBundle, exportFormat);
  }, [createdBundle, exportFormat]);

  const dynamicLimitText = useMemo(() => {
    const { limit } = executionPlan;
    if (limit.selectedCount === 0) {
      return t('Pilih minimal 1 mirror untuk menentukan kapasitas unggahan', 'Select at least 1 mirror to determine upload capacity');
    }
    if (limit.isUnlimited) {
      return t(
        'Kapasitas unggahan otomatis: Tanpa batas · seluruh mirror terpilih mendukung transfer langsung',
        'Automatic upload capacity: Unlimited · all selected mirrors support direct transfer'
      );
    }
    if (limit.limitingHost) {
      return t(
        `Kapasitas unggahan otomatis: Maks. ${limit.maxLabel} · mengikuti batas ${limit.limitingHost.name}`,
        `Automatic upload capacity: Max ${limit.maxLabel} · matched to ${limit.limitingHost.name}`
      );
    }
    return t(
      `Kapasitas unggahan otomatis: Maks. ${limit.maxLabel} · menyesuaikan mirror terpilih`,
      `Automatic upload capacity: Max ${limit.maxLabel} · matched to selected mirrors`
    );
  }, [executionPlan, t]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      {/* Compact Hero Header */}
      <section className="mb-8 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <p className="font-mono text-xs font-medium tracking-wide text-blue-600 dark:text-blue-400">
            shares.vz.gay · alias 301 share.vz.gay
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-950 text-balance sm:text-4xl dark:text-white">
            {t(
              'Distribusi Berkas Multi-Mirror dengan Auto-Failover',
              'Multi-Mirror File Distribution with Auto-Failover'
            )}
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-400">
            {t(
              `Sebarkan berkas secara paralel ke VZ Files (files.vz.gay) dan ${MIRROR_HOSTS.length}+ endpoint publik dalam satu tautan ringkas. Pemeriksaan tautan terjadwal menandai mirror mati otomatis agar unduhan selalu tersedia.`,
              `Fan out files across VZ Files (files.vz.gay) and ${MIRROR_HOSTS.length}+ public endpoints under one clean link. Scheduled link-checking flags dead mirrors automatically so downloads stay alive.`
            )}
          </p>
        </div>

        {/* Clean inline metrics */}
        <div className="grid grid-cols-3 divide-x divide-slate-200 border-t border-slate-200 pt-4 text-sm sm:flex sm:flex-nowrap sm:items-center sm:gap-x-6 sm:divide-x-0 lg:shrink-0 lg:border-t-0 lg:pt-0 dark:divide-[#232732] dark:border-[#232732]">
          <div className="pr-3 sm:pr-0 whitespace-nowrap">
            <div className="font-mono text-xl font-bold tabular-nums text-slate-950 dark:text-white">
              {MIRROR_HOSTS.length}
            </div>
            <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
              {t('Endpoint Mirror', 'Mirror Endpoints')}
            </div>
          </div>
          <div className="hidden h-8 w-px shrink-0 bg-slate-200 sm:block dark:bg-[#232732]" aria-hidden="true" />
          <div className="px-3 sm:px-0 whitespace-nowrap">
            <div className="font-mono text-xl font-bold tabular-nums text-slate-950 dark:text-white">
              {LIVE_CONNECTOR_HOSTS.length}
            </div>
            <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
              {t('Unggah Langsung', 'Direct Upload')}
            </div>
          </div>
          <div className="hidden h-8 w-px shrink-0 bg-slate-200 sm:block dark:bg-[#232732]" aria-hidden="true" />
          <div className="pl-3 sm:pl-0 whitespace-nowrap">
            <div className="font-mono text-xl font-bold tabular-nums text-slate-950 dark:text-white">
              30m
            </div>
            <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
              {t('Cron Checker', 'Cron Checker')}
            </div>
          </div>
        </div>
      </section>

      {/* Main Two-Column Workbench */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Upload / Bundle Composer (8 cols) */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-8 dark:border-[#232732] dark:bg-[#101319]">
          {/* Mode Switcher Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-[#232732]">
            <div
              role="tablist"
              aria-label={t('Mode pembuatan bundel', 'Bundle creation mode')}
              className="grid w-full grid-cols-1 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 sm:inline-flex sm:w-auto sm:flex-wrap dark:border-[#232732] dark:bg-[#0B0E14]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'file'}
                onClick={() => {
                  setMode('file');
                  setErrorMsg(null);
                }}
                className={`inline-flex items-center justify-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors sm:px-3.5 sm:text-sm ${
                  mode === 'file'
                    ? 'bg-white text-slate-950 shadow-xs dark:bg-[#171B24] dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <FileUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t('Unggah Berkas Paralel', 'Parallel File Upload')}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'links'}
                onClick={() => {
                  setMode('links');
                  setErrorMsg(null);
                }}
                className={`inline-flex items-center justify-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors sm:px-3.5 sm:text-sm ${
                  mode === 'links'
                    ? 'bg-white text-slate-950 shadow-xs dark:bg-[#171B24] dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <Link2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t('Gabungkan Tautan Mirror', 'Bundle Mirror URLs')}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'vzlink'}
                data-testid="tab-vzdesk-link"
                onClick={() => {
                  setMode('vzlink');
                  setErrorMsg(null);
                }}
                className={`inline-flex items-center justify-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors sm:px-3.5 sm:text-sm ${
                  mode === 'vzlink'
                    ? 'bg-white text-slate-950 shadow-xs dark:bg-[#171B24] dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t('Tautan VZ Desk', 'VZ Desk Link')}</span>
              </button>
            </div>

            <Link
              href="/hosts"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              <span>{t(`Jelajahi ${MIRROR_HOSTS.length} Mirror`, `Browse ${MIRROR_HOSTS.length} Mirrors`)}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-5">
            {mode === 'file' || mode === 'vzlink' ? (
              <>
                {mode === 'file' ? (
                  <>
                    {/* Dropzone with live dynamic capacity */}
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragActive(true);
                      }}
                      onDragLeave={() => setDragActive(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragActive(false);
                        const file = e.dataTransfer.files?.[0] || null;
                        handleFilePicked(file);
                      }}
                      className={`rounded-xl border border-dashed p-6 text-center transition-colors ${
                        vzUploadBlocked
                          ? 'border-red-400 bg-red-50/40 dark:border-red-700/70 dark:bg-red-950/20'
                          : executionPlan.exceedsLimit
                            ? 'border-amber-400 bg-amber-50/40 dark:border-amber-600/70 dark:bg-amber-950/20'
                            : dragActive
                              ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/20'
                              : 'border-slate-300 bg-slate-50/60 dark:border-[#2C3240] dark:bg-[#0B0E14]/60'
                      }`}
                    >
                      <input
                        ref={fileInputRef}
                        id="vz-file-input"
                        type="file"
                        hidden
                        aria-hidden="true"
                        tabIndex={-1}
                        onChange={(e) => handleFilePicked(e.target.files?.[0] || null)}
                      />
                      <Upload className="mx-auto h-7 w-7 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                      {selectedFile ? (
                        <div className="mt-3">
                          <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white">
                            {selectedFile.name}
                          </p>
                          <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                            {formatBytes(selectedFile.size)} · {selectedFile.type || 'application/octet-stream'}
                          </p>
                          <p
                            data-testid="dynamic-limit-caption"
                            className="mt-1.5 text-xs text-slate-600 dark:text-slate-400"
                          >
                            {dynamicLimitText}
                          </p>
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="mt-3 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                          >
                            {t('Ganti berkas', 'Change file')}
                          </button>
                        </div>
                      ) : (
                        <div className="mt-3">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {t(
                              'Seret & lepas berkas ke sini, atau pilih dari perangkat',
                              'Drag & drop a file here, or browse from your device'
                            )}
                          </p>
                          <p
                            data-testid="dynamic-limit-caption"
                            className="mt-1 text-xs text-slate-600 dark:text-slate-400"
                          >
                            {dynamicLimitText}
                          </p>
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="mt-4 inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:border-[#2C3240] dark:bg-[#171B24] dark:text-slate-100 dark:hover:bg-[#1F2532]"
                          >
                            <FileUp className="h-4 w-4" aria-hidden="true" />
                            <span>{t('Pilih Berkas', 'Choose File')}</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* VZ Desk `.vz*` 6-Matrix Protection Guardrail & `.vz*.zip` Wrapper */}
                    <VzPackageGuardBanner
                      inspecting={vzInspecting}
                      inspection={vzInspection}
                      mirrorCompat={vzMirrorCompat}
                      wrapAsZip={wrapVzAsZip}
                      onToggleWrapAsZip={(next) => setWrapVzZipManualOverride(next)}
                    />
                  </>
                ) : (
                  /* VZ Desk Family Share Link Copy-Paste & Direct Server-Side Mirroring */
                  <div className="space-y-4">
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 dark:border-[#232732] dark:bg-[#0B0E14]/70">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label
                          htmlFor="vzdesk-share-url"
                          className="text-xs font-semibold text-slate-800 dark:text-slate-200"
                        >
                          {t(
                            'Tempel Tautan Berbagi Keluarga VZ Desk / VZ Library',
                            'Paste VZ Desk / VZ Library Share URL'
                          )}
                        </label>
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          HTTPS · *.vz.gay allowlist
                        </span>
                      </div>

                      <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                        <input
                          id="vzdesk-share-url"
                          data-testid="vzdesk-url-input"
                          type="url"
                          value={vzLinkUrl}
                          onChange={(e) => handleVzLinkInputChange(e.target.value)}
                          placeholder="https://docs.vz.gay/s/... atau https://view.vz.gay/p/..."
                          className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-[#2C3240] dark:bg-[#101319] dark:text-slate-100"
                        />
                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handlePasteVzLink()}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-100 dark:border-[#2C3240] dark:bg-[#171B24] dark:text-slate-200 dark:hover:bg-[#1F2532]"
                          >
                            <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{t('Tempel', 'Paste')}</span>
                          </button>
                          <button
                            type="button"
                            data-testid="vzdesk-inspect-button"
                            disabled={vzLinkInspecting || !vzLinkUrl.trim()}
                            onClick={() => void inspectVzLink(vzLinkUrl)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs font-semibold text-blue-700 whitespace-nowrap shrink-0 transition-colors hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-blue-800/70 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-950/80"
                          >
                            {vzLinkInspecting ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>{t('Periksa Izin', 'Check Policy')}</span>
                          </button>
                        </div>
                      </div>

                      <p className="mt-2.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                        {t(
                          'Mendukung domain resmi ekosistem VZ Desk & VZ Library (docs.vz.gay, sheets.vz.gay, slides.vz.gay, forms.vz.gay, cite.vz.gay, desk.vz.gay, view.vz.gay, library.vz.gay, books.vz.gay, dll.). Tautan eksternal di luar ekosistem *.vz.gay otomatis ditolak.',
                          'Supports verified VZ Desk & VZ Library domains (docs.vz.gay, sheets.vz.gay, slides.vz.gay, forms.vz.gay, cite.vz.gay, desk.vz.gay, view.vz.gay, library.vz.gay, books.vz.gay, etc.). Arbitrary external URLs are rejected.'
                        )}
                      </p>
                      <p
                        data-testid="dynamic-limit-caption"
                        className="mt-1 text-[11px] text-slate-600 dark:text-slate-400"
                      >
                        {dynamicLimitText}
                      </p>
                    </div>

                    {vzLinkInspectError && (
                      <div
                        role="alert"
                        data-testid="vzdesk-link-error"
                        className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300"
                      >
                        <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{vzLinkInspectError}</span>
                      </div>
                    )}

                    <VzPackageGuardBanner
                      inspecting={vzLinkInspecting}
                      inspection={vzLinkInspection}
                      mirrorCompat={vzMirrorCompat}
                      wrapAsZip={wrapVzAsZip}
                      onToggleWrapAsZip={(next) => setWrapVzZipManualOverride(next)}
                    />

                    {vzLinkInspection?.allowedToUpload && vzLinkMeta && (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs dark:border-[#232732] dark:bg-[#101319]">
                        <label className="flex cursor-pointer items-center gap-2 text-slate-700 dark:text-slate-300">
                          <input
                            type="checkbox"
                            checked={vzLinkIncludeSource}
                            onChange={(e) => setVzLinkIncludeSource(e.target.checked)}
                            className="h-3.5 w-3.5 rounded border-slate-300 accent-blue-600"
                          />
                          <span>
                            {t(
                              'Sertakan tautan asli VZ Desk di dalam bundel mirror',
                              'Include original VZ Desk link inside the mirror bundle'
                            )}
                          </span>
                        </label>

                        <div className="flex items-center gap-3">
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                            {wrapVzAsZip ? vzLinkMeta.wrappedFileName : vzLinkMeta.fileName} ·{' '}
                            {formatBytes(wrapVzAsZip ? vzLinkMeta.wrappedSizeBytes : vzLinkMeta.fileSizeBytes)}
                          </span>
                          <button
                            type="button"
                            data-testid="vzdesk-download-package-btn"
                            disabled={vzLinkDownloading}
                            onClick={() => void handleDownloadVzPackageFromUrl()}
                            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-[#2C3240] dark:bg-[#171B24] dark:text-slate-200 dark:hover:bg-[#1F2532]"
                          >
                            {vzLinkDownloading ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>
                              {wrapVzAsZip
                                ? t('Unduh .vz*.zip', 'Download .vz*.zip')
                                : t('Unduh .vz*', 'Download .vz*')}
                            </span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Inline recovery banner if picked file or VZ package exceeds smallest checked mirror */}
                {executionPlan.exceedsLimit && activeSubjectSizeBytes > 0 && (
                  <div
                    role="status"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-200"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                      <div>
                        <div className="font-semibold">
                          {t(
                            `Berkas (${formatBytes(activeSubjectSizeBytes)}) melebihi batas ${executionPlan.limit.maxLabel}`,
                            `File (${formatBytes(activeSubjectSizeBytes)}) exceeds the ${executionPlan.limit.maxLabel} limit`
                          )}
                        </div>
                        <div className="mt-0.5 text-amber-800/90 dark:text-amber-300/90">
                          {executionPlan.incompatibleHosts.length > 0
                            ? t(
                                `Mirror berkapasitas lebih kecil: ${executionPlan.incompatibleHosts.map((h) => `${h.name} (${h.maxSizeLabel})`).join(', ')}.`,
                                `Smaller-capacity mirrors: ${executionPlan.incompatibleHosts.map((h) => `${h.name} (${h.maxSizeLabel})`).join(', ')}.`
                              )
                            : executionPlan.errorMessage}
                        </div>
                      </div>
                    </div>
                    {executionPlan.compatibleHostIds.length > 0 && (
                      <button
                        type="button"
                        onClick={handleDropIncompatibleHosts}
                        className="rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-amber-700"
                      >
                        {t(
                          `Lepas ${executionPlan.incompatibleHosts.length} mirror kecil`,
                          `Uncheck ${executionPlan.incompatibleHosts.length} smaller mirrors`
                        )}
                      </button>
                    )}
                  </div>
                )}

                {/* Upload Profile Presets */}
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {t('Profil Distribusi Mirror', 'Mirror Distribution Profile')}
                    </span>
                    <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      {selectedHostIds.length} {t('dipilih', 'selected')} ·{' '}
                      {executionPlan.limit.isUnlimited
                        ? t('Tanpa batas', 'Unlimited')
                        : t(`Maks. ${executionPlan.limit.maxLabel}`, `Max ${executionPlan.limit.maxLabel}`)}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {UPLOAD_PROFILES.map((profile) => {
                      const active = activeProfileId === profile.id;
                      return (
                        <button
                          key={profile.id}
                          type="button"
                          onClick={() => handleSelectProfile(profile.id)}
                          className={`rounded-lg border p-3 text-left transition-colors ${
                            active
                              ? 'border-blue-600 bg-blue-50/50 dark:border-blue-500 dark:bg-blue-950/20'
                              : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-[#232732] dark:bg-[#0B0E14] dark:hover:bg-[#171B24]'
                          }`}
                        >
                          <div className="text-sm font-semibold text-slate-900 dark:text-white">
                            {t(profile.nameId, profile.nameEn)}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                            {t(profile.descId, profile.descEn)}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Quick Direct Mirror Grid + Full-Catalog Paginated Modal Trigger */}
                <div>
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {t('Pilihan Cepat Endpoint Unggah Langsung', 'Quick Direct-Upload Endpoints')}
                      </span>
                      <span className="ml-2 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                        ({quickGridHosts.length} {t('tampil', 'shown')} · {LIVE_CONNECTOR_HOSTS.length}{' '}
                        {t('tersedia', 'available')})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPickerModalOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-xs font-semibold text-blue-700 whitespace-nowrap transition-colors hover:bg-blue-100 dark:border-blue-800/60 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-950/70"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {t(
                          `Pilih dari ${MIRROR_HOSTS.length} Mirror`,
                          `Browse & Pick from ${MIRROR_HOSTS.length} Mirrors`
                        )}
                      </span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3">
                    {quickGridHosts.map((host) => {
                      const checked = selectedHostIds.includes(host.id);
                      const atLimit = !checked && selectedHostIds.length >= MAX_PARALLEL_SELECT;
                      const compactSizeLabel =
                        host.maxSizeLabel.toLowerCase().includes('tanpa batas') ||
                        host.maxSizeLabel.toLowerCase().includes('unlimited')
                          ? '∞'
                          : host.maxSizeLabel;
                      return (
                        <label
                          key={host.id}
                          className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${
                            checked
                              ? 'border-blue-600 bg-blue-50/40 text-slate-950 dark:border-blue-500 dark:bg-blue-950/20 dark:text-white'
                              : atLimit
                                ? 'cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400 dark:border-[#232732] dark:bg-[#0B0E14] dark:text-slate-600'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-[#232732] dark:bg-[#0B0E14] dark:text-slate-300 dark:hover:bg-[#171B24]'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={atLimit}
                              onChange={() => toggleHost(host.id)}
                              className="h-3.5 w-3.5 shrink-0 rounded border-slate-300 accent-blue-600"
                            />
                            <span className="truncate font-medium">{host.name}</span>
                          </span>
                          <span className="flex shrink-0 items-center gap-1.5">
                            {host.directBrowserCors && (
                              <span
                                title={t(
                                  'Unggah langsung dari browser tanpa transit R2',
                                  'Direct browser upload with zero R2 transit'
                                )}
                                className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
                              >
                                0-R2
                              </span>
                            )}
                            <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                              {compactSizeLabel}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>

                  {/* Live 3-Flow Routing Strip */}
                  <div
                    data-testid="upload-flow-indicator"
                    className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs dark:border-[#232732] dark:bg-[#0B0E14]/80"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-slate-700 dark:text-slate-300">
                      <Zap
                        className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {executionPlan.strategy === 'direct_browser'
                          ? t('Alur 1: Langsung Browser · 0 R2', 'Flow 1: Direct Browser · 0 R2')
                          : executionPlan.strategy === 'direct_server'
                            ? t(
                                'Alur 2: Passthrough Worker ≤ 10 MB · 0 R2',
                                'Flow 2: Direct Worker ≤ 10 MB · 0 R2'
                              )
                            : executionPlan.strategy === 'hybrid_split'
                              ? t(
                                  'Alur 3: Hybrid (Browser 0-R2 + 1-Berkas R2 SHA-256)',
                                  'Flow 3: Hybrid (Browser 0-R2 + 1-File R2 SHA-256)'
                                )
                              : t(
                                  'Alur 3: Transit 1-Berkas R2 (Deduplikasi SHA-256)',
                                  'Flow 3: 1-File R2 Transit (SHA-256 Dedup)'
                                )}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                        · {directCorsSelectedCount}/{selectedHostIds.length}{' '}
                        {t('mirror tanpa R2', 'zero-R2 mirrors')}
                      </span>
                    </div>
                    {activeProfileId !== 'berkas-besar' && (
                      <button
                        type="button"
                        onClick={() => handleSelectProfile('berkas-besar')}
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 whitespace-nowrap transition-colors hover:bg-emerald-100 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/70"
                      >
                        <span>{t('Pakai 5 Mirror Tanpa R2', 'Use 5 Zero-R2 Mirrors')}</span>
                      </button>
                    )}
                  </div>
                </div>
              </>
            ) : (
              /* Manual Multi-Mirror URL Bundler Mode */
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="manual-filename"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {t('Nama Berkas', 'File Name')}
                    </label>
                    <input
                      id="manual-filename"
                      type="text"
                      value={manualFileName}
                      onChange={(e) => setManualFileName(e.target.value)}
                      placeholder="contoh: paket-rilis-v2.zip"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-[#2C3240] dark:bg-[#0B0E14] dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="manual-size"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {t('Ukuran (MB, opsional)', 'Size (MB, optional)')}
                    </label>
                    <input
                      id="manual-size"
                      type="number"
                      min="0"
                      step="0.1"
                      value={manualSizeMB}
                      onChange={(e) => setManualSizeMB(e.target.value)}
                      placeholder="48.5"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-[#2C3240] dark:bg-[#0B0E14] dark:text-slate-100"
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {t('Daftar Tautan Mirror Publik (maks. 50)', 'Public Mirror URLs (max 50)')}
                    </span>
                    <button
                      type="button"
                      onClick={addManualRow}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('Tambah Mirror', 'Add Mirror')}</span>
                    </button>
                  </div>
                  <div className="space-y-2">
                    {manualRows.map((row, idx) => (
                      <div key={row.id} className="flex items-center gap-2">
                        <label htmlFor={`mirror-url-${row.id}`} className="sr-only">
                          {t(`URL Mirror ${idx + 1}`, `Mirror URL ${idx + 1}`)}
                        </label>
                        <input
                          id={`mirror-url-${row.id}`}
                          type="url"
                          value={row.url}
                          onChange={(e) => updateManualRow(row.id, e.target.value)}
                          placeholder={
                            idx === 0
                              ? 'https://catbox.moe/...'
                              : idx === 1
                                ? 'https://gofile.io/d/...'
                                : 'https://pixeldrain.com/u/...'
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-[#2C3240] dark:bg-[#0B0E14] dark:text-slate-100"
                        />
                        {manualRows.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeManualRow(row.id)}
                            aria-label={t(`Hapus baris mirror ${idx + 1}`, `Remove mirror row ${idx + 1}`)}
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-red-600 dark:border-[#232732] dark:text-slate-400 dark:hover:bg-[#171B24] dark:hover:text-red-400"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                  <input
                    type="checkbox"
                    checked={verifyBeforeSave}
                    onChange={(e) => setVerifyBeforeSave(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-blue-600"
                  />
                  <span>
                    {t(
                      'Verifikasi status HTTP setiap tautan langsung saat bundel dibuat',
                      'Verify live HTTP status of every URL as the bundle is created'
                    )}
                  </span>
                </label>
              </div>
            )}

            {/* Privacy Mode Selector (4 Explicit Presets) + Shared Metadata & VZ RTC Controls */}
            <div className="space-y-4 border-t border-slate-200 pt-4 dark:border-[#232732]">
              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {t('Mode Privasi & Direktori Tautan', 'Link Privacy & Directory Mode')}
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {accessMode !== 'open' || requireKey
                      ? t('Privat · Tersembunyi dari beranda', 'Private · Hidden from directory')
                      : privacyPreset.startsWith('stealth')
                        ? t('Stealth · Tidak tampil di beranda', 'Stealth · Hidden from directory')
                        : t('Publik · Tampil di direktori', 'Public · Listed in directory')}
                  </span>
                </div>

                <div
                  role="radiogroup"
                  aria-label={t('Pilih mode privasi tautan', 'Choose link privacy mode')}
                  className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4"
                >
                  {(
                    [
                      {
                        id: 'public_unlocked' as SharePrivacyPreset,
                        labelId: 'Publik Terbuka',
                        labelEn: 'Public Unlocked',
                        descId: 'Tampil di direktori & langsung unduh',
                        descEn: 'Listed publicly, direct download',
                        icon: Globe,
                      },
                      {
                        id: 'public_locked' as SharePrivacyPreset,
                        labelId: 'Publik PIN',
                        labelEn: 'Public PIN',
                        descId: 'Tampil di direktori, terkunci PIN',
                        descEn: 'Listed publicly, PIN locked',
                        icon: Lock,
                      },
                      {
                        id: 'stealth_unlocked' as SharePrivacyPreset,
                        labelId: 'Stealth Terbuka',
                        labelEn: 'Stealth Unlocked',
                        descId: 'Tersembunyi, akses lewat tautan saja',
                        descEn: 'Unlisted, open via direct link',
                        icon: EyeOff,
                      },
                      {
                        id: 'stealth_locked' as SharePrivacyPreset,
                        labelId: 'Stealth PIN',
                        labelEn: 'Stealth PIN',
                        descId: 'Tersembunyi dari beranda & terkunci PIN',
                        descEn: 'Unlisted & PIN protected',
                        icon: Shield,
                      },
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const active = privacyPreset === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        data-testid={`privacy-preset-${opt.id}`}
                        onClick={() => {
                          setPrivacyPreset(opt.id);
                          if (opt.id === 'public_unlocked' || opt.id === 'stealth_unlocked') {
                            setPassword('');
                          }
                          setErrorMsg(null);
                        }}
                        className={`rounded-lg border p-2.5 text-left transition-colors ${
                          active
                            ? opt.id.startsWith('stealth')
                              ? 'border-violet-500 bg-violet-50/60 dark:border-violet-500 dark:bg-violet-950/30'
                              : 'border-blue-600 bg-blue-50/50 dark:border-blue-500 dark:bg-blue-950/20'
                            : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-[#232732] dark:bg-[#0B0E14] dark:hover:bg-[#171B24]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                          <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{t(opt.labelId, opt.labelEn)}</span>
                        </div>
                        <p className="mt-1 text-[11px] leading-snug text-slate-600 dark:text-slate-400">
                          {t(opt.descId, opt.descEn)}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="bundle-title" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t('Judul Bundel', 'Bundle Title')}
                  </label>
                  <input
                    id="bundle-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={t('Opsional — otomatis dari nama berkas', 'Optional — defaults to filename')}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-[#2C3240] dark:bg-[#0B0E14] dark:text-slate-100"
                  />
                </div>
                <div className={!isLockedPreset ? 'cursor-not-allowed' : ''}>
                  <label
                    htmlFor="bundle-password"
                    className={`block text-xs font-medium ${
                      isLockedPreset
                        ? 'text-slate-700 dark:text-slate-300'
                        : 'cursor-not-allowed text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1 whitespace-nowrap">
                      <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                      {isLockedPreset
                        ? t('PIN / Sandi (Wajib)', 'PIN / Password (Required)')
                        : t('PIN / Sandi (Nonaktif)', 'PIN / Password (Locked)')}
                    </span>
                  </label>
                  <input
                    id="bundle-password"
                    type="password"
                    disabled={!isLockedPreset}
                    required={isLockedPreset}
                    value={isLockedPreset ? password : ''}
                    onChange={(e) => {
                      if (!isLockedPreset) return;
                      setPassword(e.target.value);
                    }}
                    title={
                      !isLockedPreset
                        ? t(
                            'Nonaktif pada mode Terbuka — pilih Publik PIN atau Stealth PIN untuk mengisi PIN',
                            'Disabled in Open mode — select Public PIN or Stealth PIN to enter a PIN'
                          )
                        : undefined
                    }
                    placeholder={
                      isLockedPreset
                        ? t('Masukkan PIN atau sandi bundel', 'Enter bundle PIN or passphrase')
                        : t('Dinonaktifkan — tanpa PIN', 'Disabled — no PIN')
                    }
                    className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm focus:outline-none ${
                      !isLockedPreset
                        ? 'cursor-not-allowed select-none border-slate-200 bg-slate-100 text-slate-400 placeholder:text-slate-400 dark:border-[#1E232D] dark:bg-[#141820] dark:text-slate-500 dark:placeholder:text-slate-600'
                        : isLockedPreset && !password.trim()
                          ? 'border-amber-400 bg-white text-slate-900 placeholder:text-slate-400 focus:border-blue-500 dark:border-amber-600/80 dark:bg-[#0B0E14] dark:text-slate-100'
                          : 'border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:border-blue-500 dark:border-[#2C3240] dark:bg-[#0B0E14] dark:text-slate-100'
                    }`}
                  />
                </div>
                <div>
                  <label htmlFor="bundle-expiry" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t('Masa Aktif Bundel', 'Bundle Expiration')}
                  </label>
                  <select
                    id="bundle-expiry"
                    value={expiresInDays}
                    onChange={(e) => setExpiresInDays(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2C3240] dark:bg-[#0B0E14] dark:text-slate-100"
                  >
                    <option value="7">{t('7 Hari', '7 Days')}</option>
                    <option value="30">{t('30 Hari', '30 Days')}</option>
                    <option value="90">{t('90 Hari', '90 Days')}</option>
                    <option value="0">{t('Tanpa Kedaluwarsa', 'No Expiration')}</option>
                  </select>
                </div>
              </div>

              {/* Collapsible VZ RTC Advanced Access Controls */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/60 dark:border-[#232732] dark:bg-[#0B0E14]/60">
                <button
                  type="button"
                  onClick={() => setAdvancedOpen((prev) => !prev)}
                  aria-expanded={advancedOpen}
                  className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-semibold text-slate-700 transition-colors hover:text-slate-950 dark:text-slate-300 dark:hover:text-white"
                >
                  <span className="inline-flex items-center gap-2">
                    <KeyRound className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                    <span>
                      {t(
                        'Kontrol Lanjutan VZ RTC (Slug Kustom, SSO / Allowlist Email, Kunci ?key=...)',
                        'Advanced VZ RTC Controls (Custom Slug, SSO / Email Allowlist, ?key=...)'
                      )}
                    </span>
                  </span>
                  {advancedOpen ? (
                    <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  )}
                </button>

                {advancedOpen && (
                  <div className="space-y-3 border-t border-slate-200 px-3.5 py-3.5 dark:border-[#232732]">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="bundle-custom-slug"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          {t('Slug Kustom (Opsional)', 'Custom Slug (Optional)')}
                        </label>
                        <div className="mt-1 flex items-center rounded-lg border border-slate-300 bg-white focus-within:border-blue-500 dark:border-[#2C3240] dark:bg-[#101319]">
                          <span className="select-none pl-3 font-mono text-xs text-slate-400">
                            /s/
                          </span>
                          <input
                            id="bundle-custom-slug"
                            type="text"
                            value={customSlug}
                            onChange={(e) => setCustomSlug(e.target.value)}
                            placeholder="rilis-tim-2026"
                            className="w-full bg-transparent px-2 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="bundle-access-mode"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          {t('Kontrol Akses Privat (SSO / Email)', 'Private Access Gate (SSO / Email)')}
                        </label>
                        <select
                          id="bundle-access-mode"
                          value={accessMode}
                          onChange={(e) =>
                            setAccessMode(e.target.value as 'open' | 'sso_only' | 'allowlist')
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2C3240] dark:bg-[#101319] dark:text-slate-100"
                        >
                          <option value="open">
                            {t('Mengikuti Mode Privasi di Atas', 'Follow Privacy Preset Above')}
                          </option>
                          <option value="sso_only">
                            {t('Khusus Login Akun VZ (SSO)', 'VZ Account Login Only (SSO)')}
                          </option>
                          <option value="allowlist">
                            {t('Khusus Allowlist Email Akun VZ', 'Specific VZ Account Email Allowlist')}
                          </option>
                        </select>
                      </div>
                    </div>

                    {accessMode === 'allowlist' && (
                      <div>
                        <label
                          htmlFor="bundle-allowed-emails"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          {t(
                            'Daftar Email Diizinkan (pisahkan koma atau baris baru)',
                            'Allowed Emails (comma or newline separated)'
                          )}
                        </label>
                        <textarea
                          id="bundle-allowed-emails"
                          rows={2}
                          value={allowedEmailsText}
                          onChange={(e) => setAllowedEmailsText(e.target.value)}
                          placeholder="rekan1@vz.gay, rekan2@example.com"
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-[#2C3240] dark:bg-[#101319] dark:text-slate-100"
                        />
                      </div>
                    )}

                    <label className="flex cursor-pointer items-start gap-2 text-xs text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={requireKey}
                        onChange={(e) => setRequireKey(e.target.checked)}
                        className="mt-0.5 h-3.5 w-3.5 rounded accent-blue-600"
                      />
                      <span>
                        {t(
                          'Wajibkan Kunci Undangan Pribadi (?key=pk_...) — buat kunci sekali pakai atau berkuota di halaman Dashboard setelah bundel dibuat.',
                          'Require Personal Invite Key (?key=pk_...) — generate single-use or capped invite keys from the Dashboard right after creation.'
                        )}
                      </span>
                    </label>
                  </div>
                )}
              </div>
            </div>

            {submitting && (hostTelemetries.length > 0 || uploadProgressPct !== null) && (
              <UploadProgressPanel
                hosts={hostTelemetries}
                stageText={uploadStageText}
                fileName={
                  mode === 'vzlink'
                    ? wrapVzAsZip
                      ? vzLinkMeta?.wrappedFileName
                      : vzLinkMeta?.fileName
                    : selectedFile?.name
                }
              />
            )}

            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300"
              >
                <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="space-y-1 text-xs text-slate-500 dark:text-slate-400">
                <p>
                  {t(
                    'Tautan pendek shares.vz.gay/s/... mendukung alias 301 share.vz.gay/s/...',
                    'Short shares.vz.gay/s/... links automatically support the 301 alias share.vz.gay/s/...'
                  )}
                </p>
                <p>
                  {t(
                    'Berkas tunduk pada kebijakan host mirror terpilih & vz.gay:',
                    'Files follow each selected mirror host & vz.gay policy:'
                  )}{' '}
                  <button
                    type="button"
                    onClick={() => setLegalModal('terms')}
                    className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                  >
                    {t('Ketentuan', 'Terms')}
                  </button>{' '}
                  ·{' '}
                  <button
                    type="button"
                    onClick={() => setLegalModal('privacy')}
                    className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                  >
                    {t('Privasi', 'Privacy')}
                  </button>
                </p>
              </div>
              <div className="flex items-center gap-2">
                {submitting && mode === 'file' && (
                  <button
                    type="button"
                    onClick={() => void handleCancelUpload()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-[#2C3240] dark:bg-[#171B24] dark:text-slate-200 dark:hover:bg-[#1F2532]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                    <span>{t('Batalkan', 'Cancel')}</span>
                  </button>
                )}
                <button
                  type="submit"
                  data-testid="submit-share-button"
                  disabled={
                    submitting ||
                    (mode === 'file' &&
                      (vzInspecting ||
                        vzUploadBlocked ||
                        (Boolean(selectedFile) && executionPlan.exceedsLimit))) ||
                    (mode === 'vzlink' &&
                      (vzLinkInspecting ||
                        vzUploadBlocked ||
                        Boolean(vzLinkInspectError) ||
                        !vzLinkUrl.trim() ||
                        (Boolean(vzLinkMeta) && executionPlan.exceedsLimit)))
                  }
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white whitespace-nowrap transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>
                        {mode === 'file'
                          ? uploadProgressPct !== null
                            ? t(`Mengunggah ${uploadProgressPct}%...`, `Uploading ${uploadProgressPct}%...`)
                            : t('Menyebarkan ke Mirror...', 'Distributing to Mirrors...')
                          : mode === 'vzlink'
                            ? t('Mengambil & Mengunggah ke Mirror...', 'Fetching & Uploading to Mirrors...')
                            : t('Memverifikasi & Membuat Bundel...', 'Verifying & Creating Bundle...')}
                      </span>
                    </>
                  ) : (
                    <>
                      <Upload className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {mode === 'file'
                          ? t('Unggah & Buat Bundel Mirror', 'Upload & Create Mirror Bundle')
                          : mode === 'vzlink'
                            ? t('Ambil & Unggah ke Mirror', 'Fetch & Upload to Mirrors')
                            : t('Buat Bundel Mirror', 'Create Mirror Bundle')}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>

          {/* Per-host upload outcome summary */}
          {uploadOutcomes && uploadOutcomes.length > 0 && (
            <div className="mt-5 border-t border-slate-200 pt-4 dark:border-[#232732]">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t('Hasil Distribusi Paralel', 'Parallel Fan-Out Results')}
              </h3>
              <ul className="mt-2 divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-[#232732] dark:border-[#232732]">
                {uploadOutcomes.map((o) => (
                  <li key={o.hostId} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                    <span className="flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100">
                      {o.ok ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-red-500 dark:text-red-400" aria-hidden="true" />
                      )}
                      <span>{o.hostName}</span>
                    </span>
                    <span className="truncate font-mono text-slate-500 tabular-nums dark:text-slate-400">
                      {o.ok ? `${o.latencyMs ?? 0} ms` : o.error}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Right: Created Bundle Result OR Auto-Failover Explainer (4 cols) */}
        <aside className="space-y-6 lg:col-span-4">
          {createdBundle ? (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18 }}
              className="rounded-xl border border-blue-200 bg-white p-5 dark:border-blue-500/40 dark:bg-[#101319]"
            >
              <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span className="text-xs font-semibold">
                  {t('Bundel Mirror Siap Dibagikan', 'Mirror Bundle Ready')}
                </span>
              </div>
              <h2 className="mt-2 font-display text-lg font-bold text-slate-950 dark:text-white">
                {createdBundle.title}
              </h2>
              <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                {createdBundle.health.alive}/{createdBundle.health.total}{' '}
                {t('mirror aktif', 'mirrors alive')} · {formatBytes(createdBundle.fileSizeBytes)}
              </p>

              {/* Export format switcher */}
              <div className="mt-4 flex flex-wrap gap-1 border-b border-slate-200 pb-2 dark:border-[#232732]">
                {(['bundle', 'links', 'markdown', 'bbcode', 'html'] as ExportFormat[]).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setExportFormat(fmt)}
                    className={`rounded px-2 py-1 text-xs font-medium capitalize transition-colors ${
                      exportFormat === fmt
                        ? 'bg-slate-900 text-white dark:bg-blue-600'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-[#171B24]'
                    }`}
                  >
                    {fmt === 'bundle' ? t('Tautan Bundel', 'Bundle Link') : fmt}
                  </button>
                ))}
              </div>

              <pre className="mt-3 max-h-36 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800 dark:border-[#232732] dark:bg-[#0B0E14] dark:text-slate-200">
                {formattedExport}
              </pre>

              <div className="mt-4 flex flex-col gap-2">
                <Link
                  href={`/s/${createdBundle.slug}`}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 dark:hover:bg-blue-500"
                >
                  <span>{t('Buka Halaman Unduh', 'Open Download Page')}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <button
                  type="button"
                  onClick={() => void handleCopyText(formattedExport, 'export')}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:border-[#2C3240] dark:text-slate-200 dark:hover:bg-[#171B24]"
                >
                  {copiedKey === 'export' ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                      <span>{t('Tersalin', 'Copied')}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" aria-hidden="true" />
                      <span>{t('Salin Format Ini', 'Copy Formatted Links')}</span>
                    </>
                  )}
                </button>
                <Link
                  href="/dashboard"
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:border-[#2C3240] dark:text-slate-200 dark:hover:bg-[#171B24]"
                >
                  <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
                  <span>{t('Kelola di Dashboard', 'Manage in Dashboard')}</span>
                </Link>
              </div>
            </motion.div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#232732] dark:bg-[#101319]">
              <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
                {t('Mengapa Multi-Mirror di VZ Shares?', 'Why Multi-Mirror on VZ Shares?')}
              </h2>
              <ul className="mt-4 space-y-3.5 text-sm">
                <li className="flex items-start gap-3">
                  <Globe className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  <div>
                    <div className="font-medium text-slate-900 dark:text-slate-100">
                      {t('Satu Tautan, Ratusan Pilihan Mirror', 'One Link, Hundreds of Mirror Options')}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                      {t(
                        'Cukup bagikan shares.vz.gay/s/slug tanpa membanjiri pengunduh dengan puluhan URL terpisah.',
                        'Share one clean shares.vz.gay/s/slug URL instead of pasting dozens of separate links.'
                      )}
                    </p>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  <div>
                    <div className="font-medium text-slate-900 dark:text-slate-100">
                      {t('Cron Link-Checker & Auto-Failover', 'Cron Link-Checker & Auto-Failover')}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                      {t(
                        'Pemeriksaan berkala menandai tautan 404/410 dan mengalihkan tombol unduh utama ke mirror tercepat yang aktif.',
                        'Periodic health checks flag 404/410 dead links and route the primary download button to the fastest live mirror.'
                      )}
                    </p>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <Shield className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  <div>
                    <div className="font-medium text-slate-900 dark:text-slate-100">
                      {t('Kompatibilitas VZ Desk (.vz*) & Proteksi 6-Matriks', 'VZ Desk (.vz*) & 6-Matrix Protection')}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                      {t(
                        'Memeriksa izin View, Comments, Edit, No Download, Copy, dan Create Shortcuts sebelum unggah, lengkap dengan opsi bungkus .vz*.zip otomatis.',
                        'Verifies View, Comments, Edit, No Download, Copy, and Create Shortcuts rules before upload, with automatic .vz*.zip wrapping for strict mirrors.'
                      )}
                    </p>
                  </div>
                </li>
              </ul>
            </div>
          )}

          {/* Quick API Callout */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 dark:border-[#232732] dark:bg-[#101319]">
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              Public REST API
            </div>
            <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-300">
              {t(
                'Otomatiskan distribusi rilis dan pemeriksaan tautan lewat endpoint /api/v1.',
                'Automate release distribution and health checks using /api/v1 endpoints.'
              )}
            </p>
            <Link
              href="/docs"
              className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              <span>{t('Baca Dokumentasi API', 'Read API Documentation')}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </aside>
      </div>

      {/* Recent Active Share Bundles Table */}
      <section className="mt-10">
        <div className="mb-3 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
              {t('Bundel Multi-Mirror Aktif', 'Active Multi-Mirror Bundles')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t(
                'Klik bundel untuk membuka halaman unduh auto-failover atau menjalankan pemeriksaan tautan langsung.',
                'Open any bundle to inspect its auto-failover download page or trigger a live link check.'
              )}
            </p>
          </div>
          <Link
            href="/bundles"
            className="inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:underline dark:text-blue-400"
          >
            <span>{t('Kelola Semua', 'Manage All')}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-[#232732] dark:bg-[#101319]">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-[#232732] dark:text-slate-400">
                <th className="px-4 py-3">{t('Bundel & Berkas', 'Bundle & File')}</th>
                <th className="px-4 py-3">{t('Kesehatan Mirror', 'Mirror Health')}</th>
                <th className="px-4 py-3">{t('Mirror Utama (Failover)', 'Primary Failover')}</th>
                <th className="px-4 py-3 text-right">{t('Ukuran', 'Size')}</th>
                <th className="px-4 py-3 text-right">{t('Aksi', 'Action')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-[#232732]">
              {bundles.slice(0, 6).map((bundle) => {
                const primary = bundle.mirrors.find((m) => m.id === bundle.primaryMirrorId);
                return (
                  <tr
                    key={bundle.slug}
                    className="transition-colors hover:bg-slate-50/70 dark:hover:bg-[#171B24]/60"
                  >
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-white">
                        <Link href={`/s/${bundle.slug}`} className="hover:text-blue-600 dark:hover:text-blue-400">
                          {bundle.title}
                        </Link>
                        {bundle.hasPassword && (
                          <Lock
                            className="h-3.5 w-3.5 text-amber-500"
                            aria-label={t('Terproteksi sandi', 'Password protected')}
                          />
                        )}
                      </div>
                      <div className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                        shares.vz.gay/s/{bundle.slug} · {bundle.fileName}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs tabular-nums">
                      <span
                        className={
                          bundle.health.alive > 0
                            ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                            : 'font-semibold text-red-600 dark:text-red-400'
                        }
                      >
                        {bundle.health.alive}/{bundle.health.total} {t('aktif', 'alive')}
                      </span>
                      {bundle.health.dead > 0 && (
                        <span className="ml-2 text-slate-500 dark:text-slate-400">
                          · {bundle.health.dead} {t('mati dilewati', 'dead skipped')}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-700 dark:text-slate-300">
                      {primary ? (
                        <span className="font-mono">
                          {primary.hostName}
                          {primary.latencyMs !== null ? ` · ${primary.latencyMs} ms` : ''}
                        </span>
                      ) : (
                        <span className="text-red-500">{t('Tidak ada mirror aktif', 'No live mirror')}</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                      {formatBytes(bundle.fileSizeBytes)}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <Link
                        href={`/s/${bundle.slug}`}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:border-[#2C3240] dark:text-slate-200 dark:hover:bg-[#171B24]"
                      >
                        <span>{t('Buka', 'Open')}</span>
                        <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Paginated Full-Catalog Mirror Picker Modal */}
      <MirrorPickerModal
        open={pickerModalOpen}
        selectedHostIds={selectedHostIds}
        maxSelectable={MAX_PARALLEL_SELECT}
        onToggleHost={toggleHost}
        onReplaceSelection={replaceSelection}
        onUseManualLink={handleUseManualLinkFromModal}
        onClose={() => setPickerModalOpen(false)}
      />
    </div>
  );
}
