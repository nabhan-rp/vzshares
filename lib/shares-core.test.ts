import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVzAccountsAuthorizeUrl,
  classifyHttpStatus,
  computeBundleHealth,
  formatBytes,
  formatDateTimeWib,
  formatInteger,
  formatMirrorExports,
  rankMirrorsForFailover,
  selectPrimaryFailoverMirror,
  toPublicBundle,
  validateSafePublicUrl,
  type MirrorEntry,
  type ShareBundle,
} from './shares-core';
import { filterMirrorHosts, HOST_MAP, MIRROR_HOSTS, UPLOAD_PROFILES } from './hosts-registry';
import {
  generateClientApiToken,
  sealHostCredential,
  unsealHostCredential,
  verifyClientApiTokenHash,
} from './crypto-vault';
import { selectHybridContainerOrder } from './hybrid-dispatcher';

test('SSRF validator allows valid public https/http mirror URLs', () => {
  const ok1 = validateSafePublicUrl('https://files.catbox.moe/abc123.zip');
  assert.equal(ok1.valid, true);
  assert.equal(ok1.hostname, 'files.catbox.moe');

  const ok2 = validateSafePublicUrl('http://example.org/file.bin');
  assert.equal(ok2.valid, true);
});

test('SSRF validator blocks localhost, RFC1918, cloud metadata, and unsafe schemes', () => {
  const blocked = [
    'http://localhost:3000/api/secret',
    'http://127.0.0.1/admin',
    'http://169.254.169.254/latest/meta-data/',
    'http://10.0.0.1/internal',
    'http://172.16.4.12/db',
    'http://192.168.1.1/router',
    'http://[::1]:8080/',
    'http://metadata.google.internal/computeMetadata/v1/',
    'http://2130706433/',
    'javascript:alert(1)',
    'file:///etc/passwd',
    'https://user:pass@example.com/file.zip',
  ];

  for (const url of blocked) {
    const res = validateSafePublicUrl(url);
    assert.equal(res.valid, false, `Expected ${url} to be blocked`);
  }
});

test('Auto-failover ranks alive fastest mirror first and skips dead 404 mirrors', () => {
  const mirrors: MirrorEntry[] = [
    {
      id: 'm1',
      hostId: 'tmpfiles',
      hostName: 'TmpFiles',
      domain: 'tmpfiles.org',
      url: 'https://tmpfiles.org/dl/1/test.zip',
      status: 'dead',
      httpStatus: 404,
      latencyMs: 120,
      lastCheckedAt: '2026-01-01T00:00:00Z',
      retention: '60 menit',
    },
    {
      id: 'm2',
      hostId: 'gofile',
      hostName: 'Gofile',
      domain: 'gofile.io',
      url: 'https://gofile.io/d/abc123',
      status: 'alive',
      httpStatus: 200,
      latencyMs: 310,
      lastCheckedAt: '2026-01-01T00:00:00Z',
      retention: 'Aktif',
    },
    {
      id: 'm3',
      hostId: 'catbox',
      hostName: 'Catbox',
      domain: 'catbox.moe',
      url: 'https://files.catbox.moe/fast.zip',
      status: 'alive',
      httpStatus: 200,
      latencyMs: 140,
      lastCheckedAt: '2026-01-01T00:00:00Z',
      retention: 'Permanen',
    },
    {
      id: 'm4',
      hostId: 'pixeldrain',
      hostName: 'Pixeldrain',
      domain: 'pixeldrain.com',
      url: 'https://pixeldrain.com/u/slow',
      status: 'degraded',
      httpStatus: 429,
      latencyMs: 250,
      lastCheckedAt: '2026-01-01T00:00:00Z',
      retention: '120 hari',
    },
  ];

  const ranked = rankMirrorsForFailover(mirrors);
  assert.deepEqual(
    ranked.map((m) => m.id),
    ['m3', 'm2', 'm4', 'm1']
  );

  const primary = selectPrimaryFailoverMirror(mirrors);
  assert.equal(primary?.id, 'm3');

  const health = computeBundleHealth(mirrors);
  assert.equal(health.total, 4);
  assert.equal(health.alive, 2);
  assert.equal(health.degraded, 1);
  assert.equal(health.dead, 1);
  assert.equal(health.availabilityPct, 63);
});

test('Auto-failover returns null when all mirrors are dead', () => {
  const deadOnly: MirrorEntry[] = [
    {
      id: 'd1',
      hostId: 'uguu',
      hostName: 'Uguu.se',
      domain: 'uguu.se',
      url: 'https://uguu.se/dead.bin',
      status: 'dead',
      httpStatus: 410,
      latencyMs: 95,
      lastCheckedAt: '2026-01-01T00:00:00Z',
      retention: '3 jam',
    },
  ];
  assert.equal(selectPrimaryFailoverMirror(deadOnly), null);
});

test('HTTP status classifier maps codes accurately', () => {
  assert.equal(classifyHttpStatus(200), 'alive');
  assert.equal(classifyHttpStatus(302), 'alive');
  assert.equal(classifyHttpStatus(429), 'degraded');
  assert.equal(classifyHttpStatus(503), 'degraded');
  assert.equal(classifyHttpStatus(404), 'dead');
  assert.equal(classifyHttpStatus(410), 'dead');
  assert.equal(classifyHttpStatus(null), 'dead');
});

test('Mirror export formatter escapes HTML and omits dead links', () => {
  const bundle: ShareBundle = {
    slug: 'demo-pack',
    title: 'Release <v2>',
    fileName: 'release.zip',
    fileSizeBytes: 1024 * 1024 * 12,
    mimeType: 'application/zip',
    createdAt: '2026-01-01T00:00:00Z',
    expiresAt: null,
    lastCheckedAt: '2026-01-01T00:05:00Z',
    ownerSub: null,
    ownerLabel: 'Publik',
    hasPassword: false,
    downloads: 12,
    mirrors: [
      {
        id: 'a1',
        hostId: 'catbox',
        hostName: 'Catbox',
        domain: 'catbox.moe',
        url: 'https://files.catbox.moe/demo.zip',
        status: 'alive',
        httpStatus: 200,
        latencyMs: 110,
        lastCheckedAt: '2026-01-01T00:05:00Z',
        retention: 'Permanen',
      },
      {
        id: 'a2',
        hostId: 'tmpfiles',
        hostName: 'TmpFiles',
        domain: 'tmpfiles.org',
        url: 'https://tmpfiles.org/dl/dead.zip',
        status: 'dead',
        httpStatus: 404,
        latencyMs: 90,
        lastCheckedAt: '2026-01-01T00:05:00Z',
        retention: '60 menit',
      },
    ],
  };

  const pub = toPublicBundle(bundle);
  assert.equal(pub.canonicalUrl, 'https://shares.vz.gay/s/demo-pack');
  assert.equal(pub.aliasUrl, 'https://share.vz.gay/s/demo-pack');

  const md = formatMirrorExports(pub, 'markdown');
  assert.match(md, /Catbox/);
  assert.doesNotMatch(md, /TmpFiles/);

  const html = formatMirrorExports(pub, 'html');
  assert.match(html, /&lt;v2&gt;/);
  assert.equal(formatBytes(1024 * 1024 * 12), '12.0 MB');
});

test('Host registry merges VZ Ecosystem, PolyUploader, z-o-o-m.eu, and Mirrored.to with valid unique URLs', () => {
  assert.ok(MIRROR_HOSTS.length >= 800, `Expected >= 800 merged hosts, got ${MIRROR_HOSTS.length}`);

  const ids = new Set<string>();
  const domains = new Set<string>();
  for (const h of MIRROR_HOSTS) {
    assert.equal(ids.has(h.id), false, `Duplicate host id: ${h.id}`);
    assert.equal(domains.has(h.domain), false, `Duplicate host domain: ${h.domain}`);
    ids.add(h.id);
    domains.add(h.domain);
    const parsed = new URL(h.url);
    assert.equal(parsed.protocol, 'https:', `Expected https URL for ${h.id}`);
    assert.equal(parsed.hostname.replace(/^www\./, ''), h.domain);
  }

  const polyHosts = filterMirrorHosts(MIRROR_HOSTS, { source: 'PolyUploader' });
  const zoomHosts = filterMirrorHosts(MIRROR_HOSTS, { source: 'z-o-o-m.eu' });
  const mirroredHosts = filterMirrorHosts(MIRROR_HOSTS, { source: 'Mirrored.to' });
  assert.ok(polyHosts.length >= 130, `Expected >= 130 PolyUploader hosts, got ${polyHosts.length}`);
  assert.ok(zoomHosts.length >= 720, `Expected >= 720 z-o-o-m.eu hosts, got ${zoomHosts.length}`);
  assert.ok(mirroredHosts.length >= 33, `Expected >= 33 Mirrored.to hosts, got ${mirroredHosts.length}`);

  for (const domain of [
    'files.vz.gay',
    'fileditch.com',
    'byse.sx',
    'vidara.so',
    'freedl.ink',
    'savefiles.com',
    'anonmp4.com',
    'devuploads.com',
    'katfile.online',
    'streamruby.com',
    'cloudup.com',
  ]) {
    assert.ok(domains.has(domain), `Expected merged catalog to include ${domain}`);
  }

  const liveOnly = filterMirrorHosts(MIRROR_HOSTS, { liveOnly: true });
  assert.equal(liveOnly.length, 34);
  assert.ok(liveOnly.every((h) => h.liveConnector));
  assert.ok(liveOnly.some((h) => h.id === 'fileditch'));
  assert.ok(liveOnly.some((h) => h.id === 'bashuploadcom'));
  assert.ok(liveOnly.some((h) => h.id === '1fichiercom'));

  const byUptime = filterMirrorHosts(MIRROR_HOSTS, { withUptimeOnly: true, sortBy: 'uptime' });
  assert.equal(byUptime.length, 32);
  assert.equal(byUptime[0].uptime12h, 100);

  for (const cloudId of ['drivegooglecom', 'dropboxcom', 'diskyandexcom', 'mediafirecom', 'onedrivelivecom', 'meganz']) {
    const h = HOST_MAP[cloudId];
    assert.ok(h, `Expected cloud host ${cloudId}`);
    assert.equal(h.retentionDays, null, `Expected ${cloudId} to have permanent account retention`);
    assert.match(h.retention, /Permanen/i);
  }
});

test('VZ Accounts OIDC authorize URL includes PKCE S256 parameters', () => {
  const url = new URL(
    buildVzAccountsAuthorizeUrl({
      issuer: 'https://accounts.vz.gay/',
      clientId: 'vzshares',
      redirectUri: 'https://shares.vz.gay/api/auth/callback',
      state: 'st123',
      nonce: 'nc456',
      codeChallenge: 'cc789',
    })
  );

  assert.equal(url.origin, 'https://accounts.vz.gay');
  assert.equal(url.pathname, '/oauth/authorize');
  assert.equal(url.searchParams.get('client_id'), 'vzshares');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('code_challenge'), 'cc789');
  assert.equal(url.searchParams.get('state'), 'st123');
});

test('VZ Files (files.vz.gay) is registered as a first-class live mirror and in upload profiles', () => {
  const vzfiles = HOST_MAP['vzfiles'];
  assert.ok(vzfiles, 'Expected vzfiles mirror to exist');
  assert.equal(vzfiles.domain, 'files.vz.gay');
  assert.equal(vzfiles.liveConnector, true);
  assert.equal(vzfiles.directBrowserCors, true);
  assert.ok(UPLOAD_PROFILES.every((p) => p.hostIds.includes('vzfiles')));
});

test('Client API tokens are hashed securely and verified in constant time', () => {
  const { plaintext, prefix, hash } = generateClientApiToken();
  assert.ok(plaintext.startsWith('vzs_'));
  assert.equal(prefix, plaintext.slice(0, 12));
  assert.notEqual(hash, plaintext);
  assert.equal(verifyClientApiTokenHash(plaintext, hash), true);
  assert.equal(verifyClientApiTokenHash(`${plaintext}x`, hash), false);
});

test('Host credentials seal with AES-256-GCM + SHA-256 hash and unseal accurately', () => {
  const secret = 'vz-user-hash-9a8b7c6d';
  const sealed = sealHostCredential(secret);
  assert.equal(sealed.keyHash.length, 64);
  assert.notEqual(sealed.encryptedSecret, secret);
  assert.equal(unsealHostCredential(sealed.encryptedSecret), secret);
  assert.equal(unsealHostCredential('tampered.value.here'), null);
});

test('Hybrid container load balancer rotates 50:50 and respects circuit breaker failover', () => {
  const baseCircuit = { cfOpenUntil: 0, azureOpenUntil: 0, roundRobinCounter: 0 };

  const turn1 = selectHybridContainerOrder({
    mode: 'auto_rotate_hybrid',
    cfAvailable: true,
    azureAvailable: true,
    nowMs: 1000,
    circuit: baseCircuit,
  });
  assert.deepEqual(turn1.order, ['cloudflare', 'azure']);

  const turn2 = selectHybridContainerOrder({
    mode: 'auto_rotate_hybrid',
    cfAvailable: true,
    azureAvailable: true,
    nowMs: 1000,
    circuit: { ...baseCircuit, roundRobinCounter: turn1.nextRoundRobinCounter },
  });
  assert.deepEqual(turn2.order, ['azure', 'cloudflare']);

  // Circuit breaker open on Cloudflare -> skips directly to Azure
  const tripped = selectHybridContainerOrder({
    mode: 'cf_primary_azure_fallback',
    cfAvailable: true,
    azureAvailable: true,
    nowMs: 1000,
    circuit: { cfOpenUntil: 5000, azureOpenUntil: 0, roundRobinCounter: 0 },
  });
  assert.deepEqual(tripped.order, ['azure']);
});

test('Transit upload retention defaults to strict 30 minutes (1800s) and supports immediate purge', async () => {
  const {
    getTransitRetentionSeconds,
    initTransitSession,
    storeTransitChunk,
    assembleAndPurgeTransitSession,
    purgeExpiredTransitObjects,
    purgeTransitSessionNow,
  } = await import('./account-vault');

  assert.equal(getTransitRetentionSeconds(), 1800);

  const session = await initTransitSession({
    ownerSub: null,
    fileName: 'transit-test.bin',
    mimeType: 'application/octet-stream',
    totalSize: 5,
    chunkSize: 1024,
    totalChunks: 1,
    targetHosts: ['vzfiles', 'catbox'],
  });

  await storeTransitChunk(session.uploadId, 0, Buffer.from('hello'));
  const assembled = await assembleAndPurgeTransitSession(session.uploadId);
  assert.ok(assembled);
  assert.equal(assembled.fileBuffer.toString('utf8'), 'hello');

  // Immediate post-fanout purge clears transit bytes right away
  assert.equal(await purgeTransitSessionNow(session.uploadId), true);

  // Separate abandoned session still sweeps cleanly after 30 minutes (+31m)
  const abandoned = await initTransitSession({
    ownerSub: null,
    fileName: 'abandoned.bin',
    mimeType: 'application/octet-stream',
    totalSize: 4,
    chunkSize: 1024,
    totalChunks: 1,
    targetHosts: ['catbox'],
  });
  await storeTransitChunk(abandoned.uploadId, 0, Buffer.from('test'));
  const beforeExpiry = new Date(Date.now() + 5 * 60_000).toISOString();
  assert.equal(await purgeExpiredTransitObjects(beforeExpiry), 0);
  const afterExpiry = new Date(Date.now() + 31 * 60_000).toISOString();
  assert.ok((await purgeExpiredTransitObjects(afterExpiry)) >= 1);
});

test('Dynamic upload limit matches smallest checked mirror and unlocks >5GB / Unlimited on direct-browser hosts', async () => {
  const { computeEffectiveUploadLimit, R2_TRANSIT_MAX_MB } = await import('./upload-router');

  // Checking Uguu (128 MB) with Gofile (Unlimited) caps effective max to 128 MB
  const capped = computeEffectiveUploadLimit(['uguu', 'gofile']);
  assert.equal(capped.maxMB, 128);
  assert.equal(capped.maxLabel, '128 MB');
  assert.equal(capped.limitingHost?.id, 'uguu');
  assert.equal(capped.isUnlimited, false);

  // Checking only direct-browser Unlimited hosts (VZ Files + Gofile + VikingFile) -> truly Unlimited (>5GB!)
  const unlimitedDirect = computeEffectiveUploadLimit(['vzfiles', 'gofile', 'vikingfile']);
  assert.equal(unlimitedDirect.isUnlimited, true);
  assert.equal(unlimitedDirect.maxMB, null);
  assert.equal(unlimitedDirect.maxLabel, 'Tanpa batas');
  assert.equal(unlimitedDirect.allDirectBrowser, true);

  // Checking direct-browser hosts with Pixeldrain (20 GB) -> 20 GB (>5GB!)
  const twentyGbDirect = computeEffectiveUploadLimit(['vzfiles', 'gofile', 'pixeldrain']);
  assert.equal(twentyGbDirect.allDirectBrowser, true);
  assert.equal(twentyGbDirect.maxMB, 20 * 1024);
  assert.equal(twentyGbDirect.maxLabel, '20 GB');
  assert.equal(twentyGbDirect.limitingHost?.id, 'pixeldrain');

  // Including a non-CORS large host (bashupload 50 GB) caps transit ceiling to 5 GB
  const transitCapped = computeEffectiveUploadLimit(['vzfiles', 'bashuploadcom']);
  assert.equal(transitCapped.allDirectBrowser, false);
  assert.equal(transitCapped.maxMB, R2_TRANSIT_MAX_MB);
  assert.equal(transitCapped.maxLabel, '5 GB');
  assert.equal(transitCapped.cappedByTransitCeiling, true);
});

test('Adaptive chunking tunes 5 MiB for low-RAM/mobile/tight-storage and 10 MiB timeout-safe for desktop', async () => {
  const {
    resolveAdaptiveUploadProfile,
    clampTransitChunkBytes,
    LOW_END_CHUNK_BYTES,
    DESKTOP_CHUNK_BYTES,
  } = await import('./upload-router');

  const lowRam = resolveAdaptiveUploadProfile({ deviceMemoryGb: 4, viewportWidth: 1440 });
  assert.equal(lowRam.chunkSizeBytes, LOW_END_CHUNK_BYTES);
  assert.equal(lowRam.reason, 'low_memory');

  const mobile = resolveAdaptiveUploadProfile({ deviceMemoryGb: 8, viewportWidth: 390 });
  assert.equal(mobile.chunkSizeBytes, LOW_END_CHUNK_BYTES);
  assert.equal(mobile.reason, 'mobile_viewport');

  const tightStorage = resolveAdaptiveUploadProfile(
    { deviceMemoryGb: 16, viewportWidth: 1440, storageAvailableBytes: 100 * 1024 * 1024 },
    500 * 1024 * 1024
  );
  assert.equal(tightStorage.chunkSizeBytes, LOW_END_CHUNK_BYTES);
  assert.equal(tightStorage.lowStorageHeadroom, true);

  const desktop = resolveAdaptiveUploadProfile({
    deviceMemoryGb: 16,
    hardwareConcurrency: 8,
    viewportWidth: 1440,
    storageAvailableBytes: 10 * 1024 * 1024 * 1024,
  });
  assert.equal(desktop.chunkSizeBytes, DESKTOP_CHUNK_BYTES);
  assert.equal(desktop.reason, 'desktop_standard');

  assert.equal(clampTransitChunkBytes(1024), LOW_END_CHUNK_BYTES);
  assert.equal(clampTransitChunkBytes(25 * 1024 * 1024), DESKTOP_CHUNK_BYTES);
});

test('Zero-hop direct-first route planner skips R2 whenever possible and flags incompatible mirrors', async () => {
  const { planUploadExecution, DESKTOP_CHUNK_BYTES } = await import('./upload-router');

  // 8 MB (<= 10 MiB Worker RAM ceiling) to Catbox + Uguu -> direct_server, ZERO R2 transit!
  const smallPlan = planUploadExecution({
    fileSizeBytes: 8 * 1024 * 1024,
    selectedHostIds: ['catbox', 'uguu'],
    deviceHints: { deviceMemoryGb: 16, viewportWidth: 1440 },
  });
  assert.equal(smallPlan.allowed, true);
  assert.equal(smallPlan.strategy, 'direct_server');
  assert.equal(smallPlan.usesR2Transit, false);

  // 25.5 MB (> 10 MiB Worker ceiling) to VZ Files + Catbox + Litterbox + TmpFiles + Uguu
  // -> hybrid_split so VZ Files uploads browser-direct and relay mirrors use 10 MiB chunked transit!
  const mediumHybrid = planUploadExecution({
    fileSizeBytes: Math.round(25.5 * 1024 * 1024),
    selectedHostIds: ['vzfiles', 'catbox', 'litterbox', 'tmpfiles', 'uguu'],
    deviceHints: { deviceMemoryGb: 16, viewportWidth: 1440 },
  });
  assert.equal(mediumHybrid.allowed, true);
  assert.equal(mediumHybrid.strategy, 'hybrid_split');
  assert.equal(mediumHybrid.usesR2Transit, true);
  assert.deepEqual(mediumHybrid.directBrowserHostIds, ['vzfiles']);
  assert.deepEqual(mediumHybrid.serverRelayHostIds, ['catbox', 'litterbox', 'tmpfiles', 'uguu']);
  assert.equal(mediumHybrid.chunkSizeBytes, DESKTOP_CHUNK_BYTES);

  // 8 GB to VZ Files + Gofile -> direct_browser, ZERO R2 transit, ALLOWED (>5GB!)
  const hugeDirect = planUploadExecution({
    fileSizeBytes: 8 * 1024 * 1024 * 1024,
    selectedHostIds: ['vzfiles', 'gofile'],
    deviceHints: { deviceMemoryGb: 16, viewportWidth: 1440 },
  });
  assert.equal(hugeDirect.allowed, true);
  assert.equal(hugeDirect.strategy, 'direct_browser');
  assert.equal(hugeDirect.usesR2Transit, false);

  // 120 MB to Gofile (direct) + Catbox (relay) -> hybrid_split (Gofile skips R2, Catbox uses 10 MiB chunks)
  const hybrid = planUploadExecution({
    fileSizeBytes: 120 * 1024 * 1024,
    selectedHostIds: ['gofile', 'catbox'],
    deviceHints: { deviceMemoryGb: 16, viewportWidth: 1440 },
  });
  assert.equal(hybrid.allowed, true);
  assert.equal(hybrid.strategy, 'hybrid_split');
  assert.deepEqual(hybrid.directBrowserHostIds, ['gofile']);
  assert.deepEqual(hybrid.serverRelayHostIds, ['catbox']);
  assert.equal(hybrid.chunkSizeBytes, DESKTOP_CHUNK_BYTES);
  assert.equal(hybrid.estimatedParts, 12);

  // 150 MB with Uguu (128 MB) + Gofile -> blocked with 1-click recovery list
  const exceeded = planUploadExecution({
    fileSizeBytes: 150 * 1024 * 1024,
    selectedHostIds: ['uguu', 'gofile'],
    deviceHints: { deviceMemoryGb: 16, viewportWidth: 1440 },
  });
  assert.equal(exceeded.allowed, false);
  assert.equal(exceeded.exceedsLimit, true);
  assert.deepEqual(
    exceeded.incompatibleHosts.map((h) => h.id),
    ['uguu']
  );
  assert.deepEqual(exceeded.compatibleHostIds, ['gofile']);
});

test('VZ Desk .vz* 6-matrix guardrail allows compliant packages and blocks No Download, No Copy, No Shortcuts, and Private visibility', async () => {
  const {
    createVzPackageBytes,
    inspectVzUploadBuffer,
    applyRemoteVzPolicyOverlay,
  } = await import('./vz-package-guard');

  // 1. Compliant public/unlisted .vzdoc with comments enabled -> ALLOWED
  const allowedPkg = await createVzPackageBytes({
    fileName: 'panduan-publik.vzdoc',
    title: 'Panduan Publik',
    visibility: 'published',
    unlistedRole: 'commenter',
    permissions: { allowDownload: true, allowCopy: true, allowShortcut: true },
  });
  const okRes = await inspectVzUploadBuffer(allowedPkg.bytes, allowedPkg.fileName);
  assert.equal(okRes.isVzFile, true);
  assert.equal(okRes.allowedToUpload, true);
  assert.equal(okRes.checksumVerified, true);
  assert.equal(okRes.matrix.view, true);
  assert.equal(okRes.matrix.comments, true);
  assert.equal(okRes.matrix.edit, false);
  assert.equal(okRes.matrix.download, true);
  assert.equal(okRes.matrix.copy, true);
  assert.equal(okRes.matrix.createShortcuts, true);

  // 2. No Download + No Copy + No Shortcuts -> BLOCKED with all 3 violations
  const blockedPkg = await createVzPackageBytes({
    fileName: 'rahasia-klien.vzdoc',
    title: 'Dokumen Rahasia',
    visibility: 'unlisted',
    permissions: { allowDownload: false, allowCopy: false, allowShortcut: false },
  });
  const blockedRes = await inspectVzUploadBuffer(blockedPkg.bytes, blockedPkg.fileName);
  assert.equal(blockedRes.allowedToUpload, false);
  assert.equal(blockedRes.matrix.download, false);
  assert.equal(blockedRes.matrix.copy, false);
  assert.equal(blockedRes.matrix.createShortcuts, false);
  assert.ok(blockedRes.violations.some((v) => v.code === 'matrix_no_download'));
  assert.ok(blockedRes.violations.some((v) => v.code === 'matrix_no_copy'));
  assert.ok(blockedRes.violations.some((v) => v.code === 'matrix_no_shortcuts'));

  // 3. Private visibility -> View blocked
  const privatePkg = await createVzPackageBytes({
    fileName: 'internal-keuangan.vzsheet',
    extension: '.vzsheet',
    appType: 'sheets',
    visibility: 'private',
  });
  const privateRes = await inspectVzUploadBuffer(privatePkg.bytes, privatePkg.fileName);
  assert.equal(privateRes.allowedToUpload, false);
  assert.equal(privateRes.matrix.view, false);
  assert.ok(privateRes.violations.some((v) => v.code === 'matrix_no_view'));

  // 4. Live VZDESK_SERVICE remote policy overlay fails closed even if embedded manifest allowed download
  const overlaid = applyRemoteVzPolicyOverlay(okRes, {
    sharing: { visibility: 'unlisted', permissions: { allowDownload: false } },
  });
  assert.equal(overlaid.remotePolicyVerified, true);
  assert.equal(overlaid.allowedToUpload, false);
  assert.equal(overlaid.matrix.download, false);
});

test('VZ Desk .vz*.zip wrapper preserves payload integrity and still enforces 6-matrix anti-bypass inside wrapped zips', async () => {
  const {
    analyzeVzMirrorExtensionCompatibility,
    createVzPackageBytes,
    inspectVzUploadBuffer,
    wrapVzFileAsZip,
  } = await import('./vz-package-guard');

  // Strict mirror detection recommends .vz*.zip when Catbox/Uguu selected, optional on VZ Files + Gofile
  const strictCompat = analyzeVzMirrorExtensionCompatibility(['vzfiles', 'catbox', 'uguu']);
  assert.equal(strictCompat.recommendZipWrap, true);
  assert.ok(strictCompat.strictHosts.some((h) => h.id === 'catbox'));

  const permissiveCompat = analyzeVzMirrorExtensionCompatibility(['vzfiles', 'gofile', 'pixeldrain']);
  assert.equal(permissiveCompat.recommendZipWrap, false);

  // Wrap compliant .vzdoc -> .vzdoc.zip and verify re-inspection passes
  const allowedPkg = await createVzPackageBytes({
    fileName: 'laporan-rilis.vzdoc',
    visibility: 'published',
    permissions: { allowDownload: true, allowCopy: true, allowShortcut: true },
  });
  const wrappedOk = wrapVzFileAsZip(allowedPkg.bytes, allowedPkg.fileName);
  assert.equal(wrappedOk.fileName, 'laporan-rilis.vzdoc.zip');
  assert.equal(wrappedOk.mimeType, 'application/zip');

  const reinspectedOk = await inspectVzUploadBuffer(wrappedOk.bytes, wrappedOk.fileName);
  assert.equal(reinspectedOk.isVzFile, true);
  assert.equal(reinspectedOk.isWrappedZip, true);
  assert.equal(reinspectedOk.innerFileName, 'laporan-rilis.vzdoc');
  assert.equal(reinspectedOk.allowedToUpload, true);

  // Anti-bypass: wrapping a No-Download .vzdoc into a disguised .zip STILL blocks upload!
  const blockedPkg = await createVzPackageBytes({
    fileName: 'nda-terbatas.vzdoc',
    permissions: { allowDownload: false, allowCopy: true, allowShortcut: true },
  });
  const disguisedZip = wrapVzFileAsZip(blockedPkg.bytes, blockedPkg.fileName);
  const reinspectedBlocked = await inspectVzUploadBuffer(disguisedZip.bytes, 'disguised-archive.zip');
  assert.equal(reinspectedBlocked.isVzFile, true);
  assert.equal(reinspectedBlocked.isWrappedZip, true);
  assert.equal(reinspectedBlocked.allowedToUpload, false);
  assert.ok(reinspectedBlocked.violations.some((v) => v.code === 'matrix_no_download'));
});

test('VZ Desk .vzdesk cloud shortcuts reject untrusted non-vz.gay URLs', async () => {
  const { inspectVzUploadBuffer } = await import('./vz-package-guard');

  const evilShortcut = new TextEncoder().encode(
    JSON.stringify({
      schema: 'vz-desk-shortcut-v1',
      kind: 'cloud_shortcut',
      title: 'Phishing Link',
      url: 'https://evil.example.com/phish',
      nativeExtension: '.vzdoc',
    })
  );
  const evilRes = await inspectVzUploadBuffer(evilShortcut, 'bad.vzdesk');
  assert.equal(evilRes.isVzFile, true);
  assert.equal(evilRes.allowedToUpload, false);
  assert.ok(evilRes.violations.some((v) => v.code === 'untrusted_shortcut_url'));

  const trustedShortcut = new TextEncoder().encode(
    JSON.stringify({
      schema: 'vz-desk-shortcut-v1',
      kind: 'cloud_shortcut',
      docId: 'doc-12345',
      title: 'Dokumen Resmi',
      url: 'https://docs.vz.gay/?doc=doc-12345',
      nativeExtension: '.vzdoc',
      sharing: { visibility: 'published', permissions: { allowDownload: true, allowCopy: true, allowShortcut: true } },
    })
  );
  const trustedRes = await inspectVzUploadBuffer(trustedShortcut, 'resmi.vzdesk');
  assert.equal(trustedRes.isVzFile, true);
  assert.equal(trustedRes.allowedToUpload, true);
  assert.equal(trustedRes.sourceDocId, 'doc-12345');
});

test('SSO returnTo sanitizer blocks open-redirect tricks while keeping safe relative paths', async () => {
  const { sanitizeSafeReturnTo } = await import('./vz-accounts');

  assert.equal(sanitizeSafeReturnTo('/hosts?q=gofile'), '/hosts?q=gofile');
  assert.equal(sanitizeSafeReturnTo('/bundles#recent'), '/bundles#recent');
  assert.equal(sanitizeSafeReturnTo('//evil.example/phish'), '/');
  assert.equal(sanitizeSafeReturnTo('/\\evil.example/phish'), '/');
  assert.equal(sanitizeSafeReturnTo('https://evil.example/steal'), '/');
  assert.equal(sanitizeSafeReturnTo('/@evil.example'), '/');
  assert.equal(sanitizeSafeReturnTo('/foo\r\nSet-Cookie: x=1'), '/');
  assert.equal(sanitizeSafeReturnTo(null), '/');
});

test('OIDC state consumption rejects replayed authorization callbacks', async () => {
  const { consumeOidcStateOnce } = await import('./vz-accounts');
  const uniqueState = `state-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  assert.equal(await consumeOidcStateOnce(uniqueState), true);
  assert.equal(await consumeOidcStateOnce(uniqueState), false);
  assert.equal(await consumeOidcStateOnce(''), false);
});

test('OIDC ID token verification enforces Web Crypto JWKS signature (ES256 & RS256), issuer, audience, exp, and nonce', async () => {
  const { generateKeyPairSync, createSign } = await import('node:crypto');
  const { verifyOidcJwtWithJwk } = await import('./vz-accounts');

  const nowSec = Math.floor(Date.now() / 1000);

  // 1. ES256 (ECDSA P-256 IEEE-P1363) — exact format issued by accounts.vz.gay
  const ecPair = await globalThis.crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );
  const ecPubJwk = {
    ...(await globalThis.crypto.subtle.exportKey('jwk', ecPair.publicKey)),
    kid: 'vzaccounts-es256-1',
    use: 'sig',
    alg: 'ES256',
  };
  const signEs256 = async (header: object, payload: object) => {
    const h = Buffer.from(JSON.stringify(header)).toString('base64url');
    const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const data = new TextEncoder().encode(`${h}.${p}`);
    const sigBuf = await globalThis.crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      ecPair.privateKey,
      data
    );
    const sig = Buffer.from(new Uint8Array(sigBuf)).toString('base64url');
    return `${h}.${p}.${sig}`;
  };

  const validEs256Jwt = await signEs256(
    { alg: 'ES256', typ: 'JWT', kid: 'vzaccounts-es256-1' },
    {
      iss: 'https://accounts.vz.gay',
      aud: 'vzshares',
      sub: 'vz-user-es256',
      nonce: 'nonce-es256',
      exp: nowSec + 300,
    }
  );
  const es256Res = await verifyOidcJwtWithJwk({
    idToken: validEs256Jwt,
    keys: [ecPubJwk],
    expectedIssuer: 'https://accounts.vz.gay',
    expectedClientId: 'vzshares',
    expectedNonce: 'nonce-es256',
    nowSeconds: nowSec,
  });
  assert.equal(es256Res.ok, true);
  if (es256Res.ok) assert.equal(es256Res.claims.sub, 'vz-user-es256');

  // Tampered ES256 signature must fail
  const tamperedEs256 = `${validEs256Jwt.slice(0, -4)}AAAA`;
  assert.equal(
    (
      await verifyOidcJwtWithJwk({
        idToken: tamperedEs256,
        keys: [ecPubJwk],
        expectedIssuer: 'https://accounts.vz.gay',
        expectedClientId: 'vzshares',
        expectedNonce: 'nonce-es256',
        nowSeconds: nowSec,
      })
    ).ok,
    false
  );

  // 2. RS256 verification + claim checks
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pubJwk = { ...publicKey.export({ format: 'jwk' }), kid: 'test-k1', use: 'sig', alg: 'RS256' };

  const signJwt = (header: object, payload: object) => {
    const h = Buffer.from(JSON.stringify(header)).toString('base64url');
    const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signer = createSign('RSA-SHA256');
    signer.update(`${h}.${p}`);
    const sig = signer.sign(privateKey).toString('base64url');
    return `${h}.${p}.${sig}`;
  };

  const validJwt = signJwt(
    { alg: 'RS256', kid: 'test-k1', typ: 'JWT' },
    {
      iss: 'https://accounts.vz.gay',
      aud: 'vzshares',
      sub: 'user-42',
      nonce: 'nonce-abc',
      exp: nowSec + 300,
    }
  );

  const validRes = await verifyOidcJwtWithJwk({
    idToken: validJwt,
    keys: [ecPubJwk, pubJwk],
    expectedIssuer: 'https://accounts.vz.gay',
    expectedClientId: 'vzshares',
    expectedNonce: 'nonce-abc',
    nowSeconds: nowSec,
  });
  assert.equal(validRes.ok, true);
  if (validRes.ok) assert.equal(validRes.claims.sub, 'user-42');

  const badNonce = await verifyOidcJwtWithJwk({
    idToken: validJwt,
    keys: [pubJwk],
    expectedIssuer: 'https://accounts.vz.gay',
    expectedClientId: 'vzshares',
    expectedNonce: 'wrong-nonce',
    nowSeconds: nowSec,
  });
  assert.equal(badNonce.ok, false);

  const expiredJwt = signJwt(
    { alg: 'RS256', kid: 'test-k1' },
    {
      iss: 'https://accounts.vz.gay',
      aud: 'vzshares',
      sub: 'user-42',
      nonce: 'nonce-abc',
      exp: nowSec - 180,
    }
  );
  assert.equal(
    (
      await verifyOidcJwtWithJwk({
        idToken: expiredJwt,
        keys: [pubJwk],
        expectedIssuer: 'https://accounts.vz.gay',
        expectedClientId: 'vzshares',
        expectedNonce: 'nonce-abc',
        nowSeconds: nowSec,
      })
    ).ok,
    false
  );

  const algNoneToken = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(
    JSON.stringify({ iss: 'https://accounts.vz.gay', aud: 'vzshares', sub: 'u', nonce: 'n', exp: nowSec + 60 })
  ).toString('base64url')}.`;
  assert.equal(
    (
      await verifyOidcJwtWithJwk({
        idToken: algNoneToken,
        keys: [pubJwk],
        expectedIssuer: 'https://accounts.vz.gay',
        expectedClientId: 'vzshares',
        expectedNonce: 'n',
        nowSeconds: nowSec,
      })
    ).ok,
    false
  );
});

test('Pure-TS OG PNG renderer outputs valid 1200x630 PNG image buffer', async () => {
  const { renderOgPngBuffer, resolveOgCardContent } = await import('./og-png');

  for (const qs of ['type=brand', 'type=mirror&host=vzfiles', 'type=category&cat=file', 'type=vz']) {
    const content = resolveOgCardContent(new URLSearchParams(qs));
    const bytes = renderOgPngBuffer(content);
    const buf = Buffer.from(bytes);

    // Check 8-byte PNG signature
    assert.deepEqual(Array.from(buf.subarray(0, 8)), [137, 80, 78, 71, 13, 10, 26, 10]);
    // Check IHDR chunk dimensions: bytes 16..19 width, 20..23 height
    assert.equal(buf.toString('ascii', 12, 16), 'IHDR');
    assert.equal(buf.readUInt32BE(16), 1200);
    assert.equal(buf.readUInt32BE(20), 630);
    assert.ok(buf.length > 2000, `Expected non-empty PNG output for ${qs}`);
  }
});

test('AI crawler manifests describe VZ Shares accurately without leaking internal infra details', async () => {
  const { generateLlmsConciseText, generateLlmsFullText } = await import('./ai-crawler-docs');
  const concise = generateLlmsConciseText();
  const full = generateLlmsFullText();

  assert.match(concise, /shares\.vz\.gay/);
  assert.match(concise, /PT Galeri Langkah Bahagia Yuwana/);
  assert.match(full, /841/);
  assert.match(full, /\.vzdoc/);

  for (const internalTerm of [
    'CLOUDFLARE_DEPLOY',
    'setup-azure-edu',
    'bicep',
    'D1_DB',
    'R2_TRANSIT',
    'AZURE_CONTAINER_APP',
  ]) {
    assert.equal(concise.includes(internalTerm), false, `Concise llms leaked ${internalTerm}`);
    assert.equal(full.includes(internalTerm), false, `Full llms leaked ${internalTerm}`);
  }
});

test('VZ Desk URL allowlist enforces *.vz.gay ecosystem hosts and parses Desk & Library URLs accurately', async () => {
  const { parseAndValidateVzEcosystemUrl } = await import('./vz-desk-url-ingest');

  // Allowed VZ Desk & VZ Library HTTPS share links
  const docsRes = parseAndValidateVzEcosystemUrl('https://docs.vz.gay/s/panduan-tim-2026');
  assert.equal(docsRes.valid, true);
  assert.equal(docsRes.hostname, 'docs.vz.gay');
  assert.equal(docsRes.hostSpec?.extension, '.vzdoc');
  assert.equal(docsRes.shareKind, 'unlisted');
  assert.equal(docsRes.candidateApiUrls[0], 'https://docs.vz.gay/api/public/unlisted/panduan-tim-2026');

  const ugcRes = parseAndValidateVzEcosystemUrl('https://view.vz.gay/p/riset-ekonomi');
  assert.equal(ugcRes.valid, true);
  assert.equal(ugcRes.shareKind, 'ugc');
  assert.equal(ugcRes.candidateApiUrls[0], 'https://view.vz.gay/api/public/ugc/riset-ekonomi');

  const sheetsQuery = parseAndValidateVzEcosystemUrl('https://sheets.vz.gay/?doc=sheet_abc_123');
  assert.equal(sheetsQuery.valid, true);
  assert.equal(sheetsQuery.hostSpec?.extension, '.vzsheet');
  assert.equal(sheetsQuery.candidateApiUrls[0], 'https://sheets.vz.gay/api/compat/policy?docId=sheet_abc_123');

  const libRes = parseAndValidateVzEcosystemUrl('https://library.vz.gay/book/kitab-open-source');
  assert.equal(libRes.valid, true);
  assert.equal(libRes.hostSpec?.group, 'library');

  // Blocked external domains, insecure protocols, and private IPs
  const blockedUrls = [
    'https://evil.example/payload.zip',
    'https://drive.google.com/file/d/12345/view',
    'https://github.com/nabhan-rp/vzdesk',
    'https://files.vz.gay/raw/anything.zip',
    'http://docs.vz.gay/s/insecure-http',
    'https://docs.vz.gay:8443/s/custom-port',
    'http://127.0.0.1:3000/s/local',
    'https://user:pass@docs.vz.gay/s/creds',
  ];

  for (const url of blockedUrls) {
    const check = parseAndValidateVzEcosystemUrl(url);
    assert.equal(check.valid, false, `Expected ${url} to be rejected by VZ Desk domain allowlist`);
  }
});

test('VZ Desk URL ingestion builds verified .vz* package and blocks non-compliant 6-matrix, cross-domain redirects, and executables', async () => {
  const { ingestVzDeskLinkToPackage } = await import('./vz-desk-url-ingest');
  const { wrapVzFileAsZip, inspectVzUploadBuffer } = await import('./vz-package-guard');

  // 1. Compliant VZ Docs share link -> produces valid Open Package v2 .vzdoc + .vzdoc.zip
  const compliantFetch = (async () =>
    new Response(
      JSON.stringify({
        document: {
          id: 'doc-991',
          type: 'docs',
          title: 'Panduan Rilis Terbuka',
          ownerName: 'Tim Produk VZ',
          sharing: {
            visibility: 'unlisted',
            unlistedRole: 'commenter',
            permissions: {
              allowDownload: true,
              allowCopy: true,
              allowShortcut: true,
            },
          },
          payload: { docContent: '# Halo Dunia\nIsi dokumen publik.' },
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )) as unknown as typeof fetch;

  const okIngest = await ingestVzDeskLinkToPackage({
    rawUrl: 'https://docs.vz.gay/s/rilis-terbuka',
    fetchImpl: compliantFetch,
  });
  assert.equal(okIngest.ok, true);
  assert.equal(okIngest.statusCode, 200);
  assert.equal(okIngest.extension, '.vzdoc');
  assert.ok(okIngest.packageBytes && okIngest.packageBytes.byteLength > 100);
  assert.equal(okIngest.inspection?.allowedToUpload, true);
  assert.equal(okIngest.inspection?.checksumVerified, true);
  assert.equal(okIngest.inspection?.matrix.comments, true);

  const wrapped = wrapVzFileAsZip(okIngest.packageBytes!, okIngest.fileName);
  assert.equal(wrapped.fileName, 'panduan-rilis-terbuka.vzdoc.zip');
  const wrappedInspect = await inspectVzUploadBuffer(wrapped.bytes, wrapped.fileName);
  assert.equal(wrappedInspect.allowedToUpload, true);
  assert.equal(wrappedInspect.isWrappedZip, true);

  // 2. External non-vz.gay URL never even hits fetch -> 403
  let fetchCalledForExternal = false;
  const externalRes = await ingestVzDeskLinkToPackage({
    rawUrl: 'https://example.org/malware.exe',
    fetchImpl: (async () => {
      fetchCalledForExternal = true;
      return new Response('nope', { status: 200 });
    }) as unknown as typeof fetch,
  });
  assert.equal(externalRes.ok, false);
  assert.equal(externalRes.statusCode, 403);
  assert.equal(fetchCalledForExternal, false);

  // 3. Cross-domain redirect to non-vz.gay host -> blocked at hop check (403)
  const redirectBypass = await ingestVzDeskLinkToPackage({
    rawUrl: 'https://docs.vz.gay/s/redirect-trap',
    fetchImpl: (async () =>
      new Response(null, {
        status: 302,
        headers: { Location: 'https://evil.example/steal-r2.zip' },
      })) as unknown as typeof fetch,
  });
  assert.equal(redirectBypass.ok, false);
  assert.equal(redirectBypass.statusCode, 403);

  // 4. Restricted 6-matrix (No Download + No Copy + No Shortcuts) or Taken Down -> 403
  const restrictedRes = await ingestVzDeskLinkToPackage({
    rawUrl: 'https://sheets.vz.gay/s/laporan-internal',
    fetchImpl: (async () =>
      new Response(
        JSON.stringify({
          id: 'sheet-private-1',
          title: 'Neraca Terbatas',
          sharing: {
            visibility: 'unlisted',
            permissions: { allowDownload: false, allowCopy: false, allowShortcut: false },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as unknown as typeof fetch,
  });
  assert.equal(restrictedRes.ok, false);
  assert.equal(restrictedRes.statusCode, 403);
  assert.equal(restrictedRes.inspection?.allowedToUpload, false);
  assert.ok(restrictedRes.inspection?.violations.some((v) => v.code === 'matrix_no_download'));
  assert.ok(restrictedRes.inspection?.violations.some((v) => v.code === 'matrix_no_copy'));
  assert.ok(restrictedRes.inspection?.violations.some((v) => v.code === 'matrix_no_shortcuts'));

  // 5. MZ executable bytes disguised from direct package endpoint -> rejected 403
  const exeBytes = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]);
  const exeRes = await ingestVzDeskLinkToPackage({
    rawUrl: 'https://library.vz.gay/files/fake.vzbook',
    fetchImpl: (async () =>
      new Response(exeBytes, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="fake.vzbook"',
        },
      })) as unknown as typeof fetch,
  });
  assert.equal(exeRes.ok, false);
  assert.equal(exeRes.statusCode, 403);
});

test('Deterministic WIB date/time and integer formatters match across locales/timezones', () => {
  // 2026-12-13T20:52:00Z -> UTC+7 = 2026-12-14 03:52 WIB
  assert.equal(formatDateTimeWib('2026-12-13T20:52:00.000Z', 'id', true), '14 Des 2026, 03.52 WIB');
  assert.equal(formatDateTimeWib('2026-12-13T20:52:00.000Z', 'en', true), '14 Dec 2026, 03:52 WIB');
  assert.equal(formatDateTimeWib('2026-12-13T20:52:00.000Z', 'id', false), '14 Des 2026');
  assert.equal(formatDateTimeWib(null, 'id'), 'Belum diperiksa');
  assert.equal(formatDateTimeWib(null, 'en'), 'Not checked yet');

  assert.equal(formatInteger(1294, 'id'), '1.294');
  assert.equal(formatInteger(1294, 'en'), '1,294');
  assert.equal(formatInteger(418, 'id'), '418');
});

test('Upload transfer telemetry computes smoothed speed, remaining bytes, ETA, and per-host aggregate progress accurately', async () => {
  const {
    buildAggregateTransferSnapshot,
    computeSpeedAndEta,
    createInitialHostTelemetryList,
    formatEtaDuration,
    formatTransferByteSummary,
    formatTransferSpeed,
  } = await import('./upload-telemetry');

  // 1. Speed & ETA calculation (10 MiB uploaded out of 40 MiB in 2 seconds = 5 MiB/s, 30 MiB left -> 6s ETA)
  const tenMiB = 10 * 1024 * 1024;
  const fortyMiB = 40 * 1024 * 1024;
  const speed = computeSpeedAndEta({
    loadedBytes: tenMiB,
    totalBytes: fortyMiB,
    elapsedMs: 2000,
  });
  assert.equal(speed.loadedBytes, tenMiB);
  assert.equal(speed.remainingBytes, 30 * 1024 * 1024);
  assert.equal(speed.percent, 25);
  assert.equal(speed.bytesPerSecond, 5 * 1024 * 1024);
  assert.equal(speed.etaSeconds, 6);

  // 2. Formatting helpers (ID & EN)
  assert.equal(formatTransferSpeed(5 * 1024 * 1024), '5.00 MB/s');
  assert.equal(formatTransferSpeed(640 * 1024), '640 KB/s');
  assert.equal(formatTransferSpeed(null), '—');
  assert.equal(formatEtaDuration(14, 'id'), '~14 dtk');
  assert.equal(formatEtaDuration(135, 'id'), '~2 mnt 15 dtk');
  assert.equal(formatEtaDuration(135, 'en'), '~2m 15s');
  assert.equal(formatEtaDuration(0, 'id'), 'Selesai');
  assert.equal(formatEtaDuration(null, 'id'), 'Menghitung...');

  const summary = formatTransferByteSummary(tenMiB, fortyMiB, 'id');
  assert.equal(summary.transferredLabel, '10.0 MB / 40.0 MB');
  assert.equal(summary.remainingLabel, 'Sisa 30.0 MB');
  assert.equal(summary.percentLabel, '25%');

  // 3. Aggregate snapshot: 1 direct host + 2 shared relay hosts count relay stream once for real bandwidth
  const hosts = createInitialHostTelemetryList({
    selectedHostIds: ['vzfiles', 'catbox', 'tmpfiles'],
    directBrowserHostIds: ['vzfiles'],
    defaultRelayRoute: 'direct_server',
    hostNameResolver: (id) => ({ vzfiles: 'VZ Files', catbox: 'Catbox', tmpfiles: 'TmpFiles' })[id] || id,
    fileSizeBytes: twentyMiB(),
  });
  function twentyMiB() {
    return 20 * 1024 * 1024;
  }
  hosts[0] = {
    ...hosts[0],
    status: 'uploading',
    loadedBytes: tenMiB,
    remainingBytes: tenMiB,
    percent: 50,
    bytesPerSecond: 2 * 1024 * 1024,
    etaSeconds: 5,
  };
  hosts[1] = {
    ...hosts[1],
    status: 'uploading',
    loadedBytes: 5 * 1024 * 1024,
    remainingBytes: 15 * 1024 * 1024,
    percent: 25,
    bytesPerSecond: 1 * 1024 * 1024,
    etaSeconds: 15,
  };
  hosts[2] = {
    ...hosts[2],
    status: 'uploading',
    loadedBytes: 5 * 1024 * 1024,
    remainingBytes: 15 * 1024 * 1024,
    percent: 25,
    bytesPerSecond: 1 * 1024 * 1024,
    etaSeconds: 15,
  };

  const snap = buildAggregateTransferSnapshot(hosts);
  assert.equal(snap.totalBytes, fortyMiB);
  assert.equal(snap.loadedBytes, 15 * 1024 * 1024);
  assert.equal(snap.remainingBytes, 25 * 1024 * 1024);
  assert.equal(snap.bytesPerSecond, 3 * 1024 * 1024);
  assert.deepEqual(snap.activeHostNames, ['VZ Files', 'Catbox', 'TmpFiles']);
  assert.equal(snap.totalHostCount, 3);
  assert.ok(snap.etaSeconds && snap.etaSeconds >= 8 && snap.etaSeconds <= 10);
});

test('VZ RTC access policy enforces 4 privacy presets, stealth/private isolation, owner bypass, SSO/allowlist, ?key=, pause, expiry, tombstone 410, and slug rules', async () => {
  const {
    evaluateShareAccess,
    isPublicDirectoryVisible,
    resolvePrivacyConfig,
    validateCustomSlug,
  } = await import('./access-policy');

  // 1. 4 explicit presets map cleanly to visibility & directory inclusion
  const pubOpen = resolvePrivacyConfig({ privacyPreset: 'public_unlocked', hasPassword: false });
  assert.equal(pubOpen.visibility, 'public');
  assert.equal(pubOpen.accessMode, 'open');
  assert.equal(isPublicDirectoryVisible({ visibility: pubOpen.visibility, isActive: true }), true);

  const pubPin = resolvePrivacyConfig({ privacyPreset: 'public_locked', hasPassword: true });
  assert.equal(pubPin.visibility, 'public');
  assert.equal(pubPin.accessMode, 'pin');
  assert.equal(isPublicDirectoryVisible({ visibility: pubPin.visibility, isActive: true }), true);

  const stealthOpen = resolvePrivacyConfig({ privacyPreset: 'stealth_unlocked', hasPassword: false });
  assert.equal(stealthOpen.visibility, 'stealth');
  assert.equal(isPublicDirectoryVisible({ visibility: stealthOpen.visibility, isActive: true }), false);

  const stealthPin = resolvePrivacyConfig({ privacyPreset: 'stealth_locked', hasPassword: true });
  assert.equal(stealthPin.visibility, 'stealth');
  assert.equal(stealthPin.accessMode, 'pin');
  assert.equal(isPublicDirectoryVisible({ visibility: stealthPin.visibility, isActive: true }), false);

  // Private controls (SSO, allowlist, requireKey) automatically force private visibility (hidden from directory)
  const privateAllow = resolvePrivacyConfig({
    privacyPreset: 'public_unlocked',
    accessMode: 'allowlist',
    allowedEmails: ['Alice@VZ.gay', 'bob@example.com'],
    hasPassword: false,
  });
  assert.equal(privateAllow.visibility, 'private');
  assert.deepEqual(privateAllow.allowedEmails, ['alice@vz.gay', 'bob@example.com']);
  assert.equal(isPublicDirectoryVisible({ visibility: privateAllow.visibility, isActive: true }), false);

  // Paused or expired public bundles are excluded from public directory
  assert.equal(isPublicDirectoryVisible({ visibility: 'public', isActive: false }), false);
  assert.equal(
    isPublicDirectoryVisible({ visibility: 'public', isActive: true, expiresAt: '2020-01-01T00:00:00Z' }, Date.parse('2026-01-01T00:00:00Z')),
    false
  );

  // 2. Access gates evaluation
  const baseSubject = {
    slug: 'rahasia-tim',
    ownerSub: 'owner-1',
    visibility: 'private' as const,
    privacyPreset: 'stealth_locked' as const,
    accessMode: 'allowlist' as const,
    allowedEmails: ['alice@vz.gay'],
    requireKey: true,
    hasPassword: true,
    isActive: true,
    isRevoked: false,
    expiresAt: null,
  };

  // Tombstone -> HTTP 410 even before other checks
  const tombRes = evaluateShareAccess({ bundle: null, tombstoned: true });
  assert.equal(tombRes.allowed, false);
  assert.equal(tombRes.code, 'revoked_tombstone');
  assert.equal(tombRes.httpStatus, 410);

  // Owner bypasses paused, SSO, allowlist, ?key=, and PIN gates
  const ownerRes = evaluateShareAccess({
    bundle: { ...baseSubject, isActive: false },
    viewerSub: 'owner-1',
  });
  assert.equal(ownerRes.allowed, true);
  assert.equal(ownerRes.code, 'owner_bypass');

  // Visitor on paused bundle -> 403 paused
  const pausedRes = evaluateShareAccess({
    bundle: { ...baseSubject, isActive: false },
    viewerSub: 'other-user',
  });
  assert.equal(pausedRes.allowed, false);
  assert.equal(pausedRes.code, 'paused');
  assert.equal(pausedRes.httpStatus, 403);

  // Visitor without SSO -> 401 sso_required
  const ssoNeed = evaluateShareAccess({ bundle: baseSubject, viewerSub: null });
  assert.equal(ssoNeed.allowed, false);
  assert.equal(ssoNeed.code, 'sso_required');
  assert.equal(ssoNeed.httpStatus, 401);

  // Visitor signed in with unlisted email -> 403 email_not_allowed
  const emailDenied = evaluateShareAccess({
    bundle: baseSubject,
    viewerSub: 'user-2',
    viewerEmail: 'intruder@example.com',
  });
  assert.equal(emailDenied.allowed, false);
  assert.equal(emailDenied.code, 'email_not_allowed');

  // Allowed email missing ?key= -> 403 key_required
  const keyNeed = evaluateShareAccess({
    bundle: baseSubject,
    viewerSub: 'user-alice',
    viewerEmail: 'ALICE@vz.gay',
  });
  assert.equal(keyNeed.allowed, false);
  assert.equal(keyNeed.code, 'key_required');

  // Allowed email + valid key + missing PIN -> 401 pin_required
  const pinNeed = evaluateShareAccess({
    bundle: baseSubject,
    viewerSub: 'user-alice',
    viewerEmail: 'alice@vz.gay',
    providedKey: 'pk_valid',
    keyVerified: true,
  });
  assert.equal(pinNeed.allowed, false);
  assert.equal(pinNeed.code, 'pin_required');

  // All gates satisfied -> allowed 200
  const allOk = evaluateShareAccess({
    bundle: baseSubject,
    viewerSub: 'user-alice',
    viewerEmail: 'alice@vz.gay',
    providedKey: 'pk_valid',
    keyVerified: true,
    providedPin: '1234',
    pinVerified: true,
  });
  assert.equal(allOk.allowed, true);
  assert.equal(allOk.httpStatus, 200);

  // 3. Custom slug validator blocks reserved slugs, double hyphen, and short slugs
  assert.equal(validateCustomSlug('dashboard').valid, false);
  assert.equal(validateCustomSlug('ab').valid, false);
  assert.equal(validateCustomSlug('bad--slug').valid, false);
  assert.equal(validateCustomSlug('Rilis-Tim-2026').valid, true);
  assert.equal(validateCustomSlug('Rilis-Tim-2026').normalized, 'rilis-tim-2026');
});

test('R2 single-file SHA-256 deduplication matches streaming digest and all 3 upload flows including 0-R2 direct browser mirrors remain intact', async () => {
  const { createHash } = await import('node:crypto');
  const { buildR2SingleFileKey, verifySha256Diff } = await import('./access-policy');
  const { computeFileSha256Streaming, IncrementalSha256 } = await import('./browser-sha256');
  const { planUploadExecution } = await import('./upload-router');

  // 1. Streaming pure-TS SHA-256 matches Node crypto across multi-chunk buffers
  const payload = new Uint8Array(256 * 1024 + 137);
  for (let i = 0; i < payload.length; i += 1) {
    payload[i] = (i * 31 + 17) & 0xff;
  }
  const expectedDigest = createHash('sha256').update(payload).digest('hex');

  const inc = new IncrementalSha256();
  inc.update(payload.subarray(0, 65536));
  inc.update(payload.subarray(65536, 190000));
  inc.update(payload.subarray(190000));
  assert.equal(inc.digestHex(), expectedDigest);

  const blobDigest = await computeFileSha256Streaming(new Blob([payload]));
  assert.equal(blobDigest, expectedDigest);

  // 2. Single-file R2 content-addressed key & SHA-256 diff verification
  const r2Key = buildR2SingleFileKey(blobDigest);
  assert.equal(r2Key, `transit/sha256/${expectedDigest}`);
  assert.equal(verifySha256Diff(expectedDigest, blobDigest).matched, true);
  assert.equal(
    verifySha256Diff(expectedDigest, '0'.repeat(64)).matched,
    false
  );

  // 3. All 3 upload flows remain intact & berkas-besar preset uses 5 zero-R2 direct-browser mirrors
  const largePreset = UPLOAD_PROFILES.find((p) => p.id === 'berkas-besar');
  assert.ok(largePreset, 'berkas-besar preset must exist');
  assert.equal(largePreset.hostIds.length, 5);
  for (const hostId of largePreset.hostIds) {
    assert.equal(HOST_MAP[hostId]?.directBrowserCors, true, `Expected ${hostId} to be 0-R2 directBrowserCors`);
  }

  // Flow 1: Pure Direct Browser (0 R2) for 95 MB on berkas-besar mirrors
  const flow1 = planUploadExecution({
    fileSizeBytes: 95 * 1024 * 1024,
    selectedHostIds: largePreset.hostIds,
  });
  assert.equal(flow1.allowed, true);
  assert.equal(flow1.strategy, 'direct_browser');
  assert.equal(flow1.serverRelayHostIds.length, 0);

  // Flow 2: Direct Worker Passthrough (0 R2) for <= 10 MiB on non-CORS mirrors
  const flow2 = planUploadExecution({
    fileSizeBytes: 8 * 1024 * 1024,
    selectedHostIds: ['catbox', 'tmpfiles'],
  });
  assert.equal(flow2.allowed, true);
  assert.equal(flow2.strategy, 'direct_server');

  // Flow 3: Hybrid Split (Direct Browser 0-R2 + 1-File R2 SHA-256 Transit) for 95 MB mixed mirrors
  const flow3Hybrid = planUploadExecution({
    fileSizeBytes: 95 * 1024 * 1024,
    selectedHostIds: ['vzfiles', 'gofile', 'catbox', 'uguu'],
  });
  assert.equal(flow3Hybrid.allowed, true);
  assert.equal(flow3Hybrid.strategy, 'hybrid_split');
  assert.deepEqual(flow3Hybrid.directBrowserHostIds, ['vzfiles', 'gofile']);
  assert.deepEqual(flow3Hybrid.serverRelayHostIds, ['catbox', 'uguu']);
});

test('unlocked privacy presets (public_unlocked & stealth_unlocked) strictly ignore/clear PINs', async () => {
  const { createBundle, createBundleAsync, updateOwnerBundleAsync } = await import('./shares-store');

  const b1 = createBundle({
    title: 'Open Public Bundle',
    fileName: 'open.bin',
    fileSizeBytes: 128,
    privacyPreset: 'public_unlocked',
    password: 'stray-pin-should-be-ignored',
    mirrors: [],
  });
  assert.equal(b1.privacyPreset, 'public_unlocked');
  assert.equal(b1.hasPassword, false);
  assert.equal(b1.accessMode, 'open');

  const b2 = await createBundleAsync({
    title: 'Locked Stealth Bundle',
    fileName: 'stealth.bin',
    fileSizeBytes: 256,
    ownerSub: 'owner-pin-test',
    privacyPreset: 'stealth_locked',
    password: 'secret-pin',
    mirrors: [],
  });
  assert.equal(b2.privacyPreset, 'stealth_locked');
  assert.equal(b2.hasPassword, true);
  assert.equal(b2.accessMode, 'pin');

  // Switching to stealth_unlocked clears existing PIN even if password is sent
  const switched = await updateOwnerBundleAsync(b2.slug, 'owner-pin-test', {
    privacyPreset: 'stealth_unlocked',
    password: 'ignored-new-pin',
  });
  assert.ok(switched.bundle);
  assert.equal(switched.bundle.privacyPreset, 'stealth_unlocked');
  assert.equal(switched.bundle.hasPassword, false);
  assert.equal(switched.bundle.accessMode, 'open');
});




