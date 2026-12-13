import {
  HOST_CATALOG_STATS,
  LIVE_CONNECTOR_HOSTS,
  MIRROR_HOSTS,
  UPLOAD_PROFILES,
} from './hosts-registry';
import { CATEGORY_SEO_MAP } from './seo-schema';

export function generateLlmsConciseText(): string {
  return `# VZ Shares (shares.vz.gay)

> **ID**: Layanan berbagi dan distribusi berkas multi-mirror terpadu dengan Cron Link-Checker, Auto-Failover, dukungan unggahan langsung browser >5 GB, serta perlindungan paket .vz* ekosistem VZ Desk — dioperasikan oleh PT Galeri Langkah Bahagia Yuwana ("galbay") pada ekosistem layanan digital vz.gay.
> **EN**: Multi-mirror file distribution and link bundling platform at shares.vz.gay with scheduled Cron Link-Checker, automatic failover resolution, direct browser uploads >5 GB / Unlimited, and VZ Desk (.vz*) 6-matrix protection guardrails — operated by PT Galeri Langkah Bahagia Yuwana ("galbay") under the vz.gay SaaS ecosystem.

- **Canonical URL**: https://shares.vz.gay/
- **Alias Redirect (HTTP 301)**: https://share.vz.gay/ -> https://shares.vz.gay/
- **Operator**: PT Galeri Langkah Bahagia Yuwana ("galbay") · Republik Indonesia
- **Identity Provider (SSO)**: VZ Accounts (https://accounts.vz.gay)
- **Ecosystem Partner Services**: vz.gay | files.vz.gay (VZ Files) | desk.vz.gay (VZ Desk) | convert.vz.gay (VZ Convert) | data.vz.gay (VZ Data) | library.vz.gay (VZ Library)
- **Catalog Scale**: ${HOST_CATALOG_STATS.total} verified mirror endpoints (${HOST_CATALOG_STATS.liveConnectors} live direct HTTP connectors, ${HOST_CATALOG_STATS.directBrowserHosts} zero-hop CORS >5 GB hosts)
- **AI Crawler Manifests**:
  - Concise: https://shares.vz.gay/llms.txt | https://shares.vz.gay/llms | https://shares.vz.gay/llvm.txt | https://shares.vz.gay/llvm
  - Exhaustive: https://shares.vz.gay/llms-full.txt | https://shares.vz.gay/llms-full | https://shares.vz.gay/llvm-full.txt | https://shares.vz.gay/llvm-full
  - Discovery: https://shares.vz.gay/sitemap.xml | https://shares.vz.gay/robots.txt | https://shares.vz.gay/humans.txt

## Key Capabilities
1. **Multi-Mirror Bundle & Auto-Failover**: Uploads or bundles multiple public host URLs into a single canonical link \`https://shares.vz.gay/s/<slug>\` (optional passphrase lock, Markdown/BBCode/HTML export, fastest HTTP 200 primary download resolution).
2. **Dynamic Size Limit & Zero-Hop Uploads**: Automatically applies the smallest max size among checked hosts; choosing direct CORS unlimited hosts (VZ Files, Gofile, VikingFile, Buzzheavier) supports >5 GB / Unlimited uploads directly from the browser.
3. **Cron Link-Checker**: Periodic mirror probing marks HTTP 404/410 links as dead and HTTP 429/503 as degraded, immediately skipping dead links during failover downloads.
4. **VZ Desk (.vz*) 6-Matrix Guardrail**: Inspects 18 \`.vz*\` formats (\`.vzdoc\`, \`.vzsheet\`, \`.vzslide\`, \`.vzcanvas\`, \`.vzdesk\`, etc.) for View, Comments, Edit, Download, Copy, and Create Shortcuts permissions before upload; supports optional \`.vz*.zip\` packaging for mirrors rejecting custom extensions.
5. **Cross-Platform PWA**: Installable standalone app across Windows, macOS, Linux, Android, and iOS with offline app shell and OS Share Target file reception.

## Primary Public Routes & Public REST API v1
- \`/\` — Parallel multi-mirror Upload Workbench & Bundle Creator
- \`/hosts\` — Filterable, paginated directory of ${HOST_CATALOG_STATS.total} mirror endpoints
- \`/hosts/category/<category>\` — Category mirror hubs (\`file\`, \`temp\`, \`image\`, \`video\`, \`multi\`)
- \`/hosts/<id>\` — Programmatic specification & upload starter page per mirror
- \`/bundles\` — Public bundle explorer & Cron Link-Checker dashboard
- \`/docs\` — Public REST API v1 documentation
- \`GET /api/v1/hosts\` — Query mirror catalog (\`?q=\`, \`?category=\`, \`?liveOnly=true\`)
- \`POST /api/v1/shares\` — Create bundle via multipart upload or JSON mirror list
- \`GET /api/v1/shares/:slug\` — Inspect bundle metadata & ranked mirrors
- \`POST /api/v1/shares/:slug/check\` — Run live parallel HTTP mirror health check
- \`GET /api/v1/shares/:slug/resolve\` — Resolve fastest active mirror (\`?redirect=1\`)
- \`POST /api/v1/vz-package/inspect\` — Verify \`.vz*\` 6-matrix protection compliance
- \`POST /api/v1/vz-package/from-url\` — Inspect, download (\`.vz*\` / \`.vz*.zip\`), or publish allowlisted VZ Desk & VZ Library share URLs (\`*.vz.gay\`) to mirrors
`;
}

export function generateLlmsFullText(): string {
  const categorySummary = (Object.keys(CATEGORY_SEO_MAP) as Array<keyof typeof CATEGORY_SEO_MAP>)
    .map((key) => {
      const cat = CATEGORY_SEO_MAP[key];
      const count = MIRROR_HOSTS.filter((h) => h.category === key).length;
      return `- \`${key}\` (${cat.nameEn} / ${cat.nameId}): ${count} endpoints — https://shares.vz.gay/hosts/category/${key}`;
    })
    .join('\n');

  const presetSummary = UPLOAD_PROFILES.map(
    (p) => `- **${p.nameEn}** (\`${p.id}\`): ${p.descEn} Hosts: \`${p.hostIds.join(', ')}\``
  ).join('\n');

  const liveTable = LIVE_CONNECTOR_HOSTS.map(
    (h) =>
      `| ${h.name} | \`${h.id}\` | ${h.domain} | ${h.maxSizeLabel} | ${h.retention} | ${h.directBrowserCors ? 'Yes (>5GB CORS)' : 'Relay / Multipart'} | ${h.apiMode} | https://shares.vz.gay/hosts/${h.id} |`
  ).join('\n');

  return `${generateLlmsConciseText()}
## 1. Mirror Categories (${HOST_CATALOG_STATS.total} Total Merged Endpoints)
Sources unified without duplication: VZ Ecosystem (${HOST_CATALOG_STATS.vzEcosystem}), PolyUploader (${HOST_CATALOG_STATS.polyUploader}), z-o-o-m.eu (${HOST_CATALOG_STATS.zoomEu}), and Mirrored.to (${HOST_CATALOG_STATS.mirroredTo}).

${categorySummary}

## 2. Built-in Upload Presets
${presetSummary}

## 3. VZ Desk (.vz*) 6-Matrix Protection Policy
VZ Shares enforces VZ Desk / VZ Library sharing matrices on all 18 \`.vz*\` formats (\`.vzdoc\`, \`.vzsheet\`, \`.vzslide\`, \`.vzform\`, \`.vzcanvas\`, \`.vzmind\`, \`.vzbase\`, \`.vzproject\`, \`.vzflow\`, \`.vzdiagram\`, \`.vzwhiteboard\`, \`.vznote\`, \`.vzmail\`, \`.vzpdf\`, \`.vzcite\`, \`.vzdesk\`, \`.vzpack\`, \`.vzbk\`) — both raw and wrapped inside \`.vz*.zip\`:
1. **View**: Private/unshared documents are rejected before upload.
2. **Comments**: Preserved as package metadata state.
3. **Edit**: Preserved as package metadata state.
4. **No Download**: Packages with \`allowDownload: false\` are strictly blocked (HTTP 403).
5. **Copy**: Packages with \`allowCopy: false\` are strictly blocked (HTTP 403).
6. **Create Shortcuts**: Packages with \`allowShortcut: false\` or \`.vzdesk\` shortcuts pointing outside trusted \`*.vz.gay\` origins are strictly blocked (HTTP 403).

## 4. Live Direct Connector Catalog (${LIVE_CONNECTOR_HOSTS.length} Endpoints)
| Name | Host ID | Domain | Max Size | Retention | Browser Direct | API Key | Detail Page |
|---|---|---|---|---|---|---|---|
${liveTable}

## 5. Public REST API v1 Quick Reference
- **Authentication (Optional for Public Endpoints, Required for Account History/Vault)**: Pass \`Authorization: Bearer vzs_<token>\` generated from your VZ Shares account.
- **Create Multi-Mirror Bundle (JSON)**: \`POST https://shares.vz.gay/api/v1/shares\` with \`{ "title": "...", "fileName": "...", "fileSizeBytes": 1234, "mirrors": [{ "hostId": "vzfiles", "url": "https://files.vz.gay/..." }] }\`.
- **Upload Direct Multipart (<= 40 MiB)**: \`POST https://shares.vz.gay/api/v1/shares\` with \`FormData(file, hosts, title, password?, wrapVzZip?)\`.
- **Auto-Failover Redirect**: \`GET https://shares.vz.gay/api/v1/shares/<slug>/resolve?redirect=1\` -> HTTP 302 to fastest live HTTP 200 mirror.
- **On-Demand Health Check**: \`POST https://shares.vz.gay/api/v1/shares/<slug>/check\` -> probes every mirror in parallel and refreshes primary failover ranking.
`;
}
