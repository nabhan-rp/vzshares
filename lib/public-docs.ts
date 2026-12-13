export interface DocCodeExample {
  lang: 'curl' | 'javascript' | 'python';
  label: string;
  code: string;
}

export interface DocSection {
  id: string;
  titleId: string;
  titleEn: string;
  bodyId: string;
  bodyEn: string;
  method?: 'GET' | 'POST' | 'DELETE';
  endpoint?: string;
  queryParams?: Array<{ name: string; type: string; required?: boolean; descId: string; descEn: string }>;
  examples?: DocCodeExample[];
  responseJson?: string;
}

export interface DocPage {
  slug: string;
  groupId: 'panduan' | 'api-publik';
  groupLabelId: string;
  groupLabelEn: string;
  titleId: string;
  titleEn: string;
  summaryId: string;
  summaryEn: string;
  sections: DocSection[];
}

export const PUBLIC_DOCS_PAGES: DocPage[] = [
  {
    slug: 'pengantar',
    groupId: 'panduan',
    groupLabelId: 'Panduan Pengguna',
    groupLabelEn: 'User Guide',
    titleId: 'Pengantar VZ Shares',
    titleEn: 'Introduction to VZ Shares',
    summaryId:
      'Satu tautan berbagi di shares.vz.gay (alias share.vz.gay) yang menyebarkan berkas ke puluhan hingga ratusan mirror publik secara paralel dengan auto-failover.',
    summaryEn:
      'A single share link at shares.vz.gay (301 alias share.vz.gay) that fans out files across dozens to hundreds of public mirrors in parallel with automatic failover.',
    sections: [
      {
        id: 'cara-kerja',
        titleId: 'Cara Kerja Multi-Mirror & Auto-Failover',
        titleEn: 'How Multi-Mirror & Auto-Failover Works',
        bodyId:
          'Saat Anda mengunggah berkas atau mendaftarkan kumpulan tautan mirror, VZ Shares membungkus semua tujuan ke dalam satu tautan ringkas di shares.vz.gay/s/<slug>. Pengunduh tidak perlu mencoba tautan satu per satu: tombol unduh utama otomatis mengarahkan ke mirror yang aktif (HTTP 200) dengan latensi terendah.',
        bodyEn:
          'When you upload a file or register a set of mirror URLs, VZ Shares wraps every destination into one clean link at shares.vz.gay/s/<slug>. Downloaders never have to guess which host is still online: the primary download button automatically resolves to the fastest live HTTP 200 mirror.',
      },
      {
        id: 'cron-link-checker',
        titleId: 'Pemeriksaan Tautan Terjadwal (Cron Link-Checker)',
        titleEn: 'Scheduled Cron Link-Checker',
        bodyId:
          'VZ Shares menjalankan pemeriksaan kesehatan tautan secara berkala setiap 30 menit dan mendukung pemeriksaan instan sesuai permintaan. Tautan yang mengembalikan HTTP 404, 410, atau tidak dapat dijangkau ditandai sebagai mati dan langsung dilewati dari antrean failover.',
        bodyEn:
          'VZ Shares periodically verifies mirror availability every 30 minutes and supports on-demand checks. Mirrors returning HTTP 404, 410, or timing out are flagged dead and immediately skipped by auto-failover.',
      },
      {
        id: 'profil-dan-kunci-api',
        titleId: 'Profil Unggahan & Kunci API Host',
        titleEn: 'Upload Profiles & Host API Keys',
        bodyId:
          'Anda dapat menggunakan preset profil unggahan (Cepat & Anonim, Arsip Tahan Lama, Berkas Besar) atau memilih kombinasi dari VZ Files (files.vz.gay) dan 840+ endpoint publik terverifikasi (gabungan katalog PolyUploader, z-o-o-m.eu, dan Mirrored.to). Untuk host yang memerlukan atau mendukung kunci API pribadi, simpan kunci secara terenkripsi di akun VZ Anda atau lokal di peramban melalui halaman Daftar Mirror.',
        bodyEn:
          'Use built-in upload presets (Fast & Anonymous, Long-Retention Archive, Large Files) or pick any combination from VZ Files (files.vz.gay) and 840+ verified public endpoints (merged from PolyUploader, z-o-o-m.eu, and Mirrored.to). For hosts that support or require personal API keys, store them encrypted in your VZ account or locally via the Mirrors Directory.',
      },
    ],
  },
  {
    slug: 'rest-api',
    groupId: 'api-publik',
    groupLabelId: 'Referensi Public REST API',
    groupLabelEn: 'Public REST API Reference',
    titleId: 'Ikhtisar Public REST API',
    titleEn: 'Public REST API Overview',
    summaryId:
      'Integrasikan distribusi multi-mirror, pemeriksaan kesehatan tautan, dan resolusi auto-failover langsung dari skrip CI/CD atau aplikasi Anda.',
    summaryEn:
      'Integrate multi-mirror distribution, link health checks, and auto-failover resolution directly into your automation scripts or applications.',
    sections: [
      {
        id: 'base-url',
        titleId: 'Base URL & Format Respons',
        titleEn: 'Base URL & Response Format',
        bodyId:
          'Seluruh endpoint Public REST API tersedia di bawah jalur /api/v1 dan mengembalikan payload JSON UTF-8. Domain alias https://share.vz.gay/s/<slug> secara otomatis dialihkan dengan status 301 ke https://shares.vz.gay/s/<slug>.',
        bodyEn:
          'All Public REST API endpoints live under /api/v1 and return UTF-8 JSON payloads. The alias domain https://share.vz.gay/s/<slug> permanently redirects (HTTP 301) to https://shares.vz.gay/s/<slug>.',
        examples: [
          {
            lang: 'curl',
            label: 'cURL',
            code: `curl -s https://shares.vz.gay/api/v1/hosts?liveOnly=true`,
          },
          {
            lang: 'javascript',
            label: 'JavaScript',
            code: `const res = await fetch('https://shares.vz.gay/api/v1/hosts?liveOnly=true');
const { hosts, total } = await res.json();
console.log(total, hosts[0]);`,
          },
          {
            lang: 'python',
            label: 'Python',
            code: `import requests
data = requests.get('https://shares.vz.gay/api/v1/hosts', params={'liveOnly': 'true'}).json()
print(data['total'], data['hosts'][0]['name'])`,
          },
        ],
      },
      {
        id: 'daftar-host',
        titleId: 'GET /api/v1/hosts — Direktori Mirror Publik',
        titleEn: 'GET /api/v1/hosts — Public Mirror Directory',
        method: 'GET',
        endpoint: '/api/v1/hosts',
        bodyId:
          'Mengambil daftar lengkap 840+ endpoint hosting publik beserta batas ukuran berkas, masa retensi, kebutuhan kunci API, rasio sukses unggah, dan status konektor langsung.',
        bodyEn:
          'Retrieves the full catalog of 840+ public hosting endpoints including max file size, retention policy, API key requirement, upload success rates, and live connector support.',
        queryParams: [
          { name: 'q', type: 'string', descId: 'Kata kunci nama atau domain host', descEn: 'Search query matching host name or domain' },
          { name: 'category', type: 'file | temp | image | video | multi', descId: 'Saring berdasarkan kategori host', descEn: 'Filter by endpoint category' },
          { name: 'liveOnly', type: 'boolean', descId: 'Tampilkan hanya host dengan unggah paralel langsung', descEn: 'Return only hosts supporting direct parallel upload' },
        ],
        responseJson: `{
  "total": 34,
  "hosts": [
    {
      "id": "catbox",
      "name": "Catbox",
      "domain": "catbox.moe",
      "category": "file",
      "maxSizeLabel": "200 MB",
      "retention": "Permanen",
      "apiMode": "optional",
      "liveConnector": true
    }
  ]
}`,
      },
    ],
  },
  {
    slug: 'shares-endpoints',
    groupId: 'api-publik',
    groupLabelId: 'Referensi Public REST API',
    groupLabelEn: 'Public REST API Reference',
    titleId: 'Bundel Mirror & Unggahan',
    titleEn: 'Share Bundles & Uploads',
    summaryId:
      'Buat bundel multi-mirror lewat multipart/form-data atau JSON tautan mirror, ambil detail bundel, dan hapus bundel.',
    summaryEn:
      'Create multi-mirror bundles via multipart file fan-out or JSON mirror lists, inspect bundle metadata, and delete bundles.',
    sections: [
      {
        id: 'buat-bundel',
        titleId: 'POST /api/v1/shares — Buat Bundel Multi-Mirror',
        titleEn: 'POST /api/v1/shares — Create Multi-Mirror Bundle',
        method: 'POST',
        endpoint: '/api/v1/shares',
        bodyId:
          'Menerima multipart/form-data (bidang file + hosts dipisahkan koma) untuk menyebarkan berkas secara paralel, atau application/json dengan daftar mirrors URL publik untuk membungkus tautan mirror yang sudah ada.',
        bodyEn:
          'Accepts multipart/form-data (file field + comma-separated hosts) for parallel upload fan-out, or application/json with public mirror URLs to bundle existing links.',
        examples: [
          {
            lang: 'curl',
            label: 'cURL',
            code: `curl -X POST https://shares.vz.gay/api/v1/shares \\
  -H "Authorization: Bearer vzs_YOUR_API_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{
    "title": "Release Pack v1.2",
    "fileName": "release-v1.2.zip",
    "fileSizeBytes": 12582912,
    "mirrors": [
      { "hostId": "vzfiles", "url": "https://files.vz.gay/" },
      { "hostId": "catbox", "url": "https://files.catbox.moe/demo.zip" },
      { "hostId": "gofile", "url": "https://gofile.io/d/demo123" }
    ]
  }'`,
          },
          {
            lang: 'javascript',
            label: 'JavaScript',
            code: `const form = new FormData();
form.append('file', fileBlob, 'archive.zip');
form.append('title', 'Archive Release');
form.append('hosts', 'vzfiles,catbox,litterbox,tmpfiles,uguu');

const res = await fetch('https://shares.vz.gay/api/v1/shares', {
  method: 'POST',
  headers: { Authorization: 'Bearer vzs_YOUR_API_TOKEN' },
  body: form,
});
const { bundle } = await res.json();
console.log(bundle.canonicalUrl);`,
          },
          {
            lang: 'python',
            label: 'Python',
            code: `import requests

with open('archive.zip', 'rb') as f:
    res = requests.post(
        'https://shares.vz.gay/api/v1/shares',
        headers={'Authorization': 'Bearer vzs_YOUR_API_TOKEN'},
        files={'file': ('archive.zip', f)},
        data={'title': 'Archive Release', 'hosts': 'vzfiles,catbox,litterbox,tmpfiles'}
    )
print(res.json()['bundle']['canonicalUrl'])`,
          },
        ],
        responseJson: `{
  "bundle": {
    "slug": "release-pack-a9k2m1",
    "canonicalUrl": "https://shares.vz.gay/s/release-pack-a9k2m1",
    "aliasUrl": "https://share.vz.gay/s/release-pack-a9k2m1",
    "health": { "total": 2, "alive": 2, "dead": 0, "availabilityPct": 100 }
  }
}`,
      },
      {
        id: 'detail-bundel',
        titleId: 'GET /api/v1/shares/:slug — Detail & Daftar Mirror',
        titleEn: 'GET /api/v1/shares/:slug — Inspect Bundle & Mirrors',
        method: 'GET',
        endpoint: '/api/v1/shares/:slug',
        bodyId:
          'Mengembalikan metadata berkas, ringkasan kesehatan tautan, serta daftar mirror yang sudah diurutkan berdasarkan peringkat auto-failover.',
        bodyEn:
          'Returns file metadata, availability summary, and mirror entries ordered by auto-failover priority.',
        examples: [
          {
            lang: 'curl',
            label: 'cURL',
            code: `curl -s https://shares.vz.gay/api/v1/shares/vz-design-kit-2026`,
          },
          {
            lang: 'javascript',
            label: 'JavaScript',
            code: `const res = await fetch('https://shares.vz.gay/api/v1/shares/vz-design-kit-2026');
const { bundle } = await res.json();
console.log(bundle.primaryMirrorId, bundle.health);`,
          },
          {
            lang: 'python',
            label: 'Python',
            code: `import requests
bundle = requests.get('https://shares.vz.gay/api/v1/shares/vz-design-kit-2026').json()['bundle']
print(bundle['health'])`,
          },
        ],
      },
      {
        id: 'vzdesk-url-ingest',
        titleId: 'POST /api/v1/vz-package/from-url — Cerminkan Tautan VZ Desk',
        titleEn: 'POST /api/v1/vz-package/from-url — Mirror VZ Desk Link',
        method: 'POST',
        endpoint: '/api/v1/vz-package/from-url',
        bodyId:
          'Memeriksa matriks perlindungan 6-izin tautan VZ Desk atau VZ Library (domain *.vz.gay saja), mengemasnya menjadi arsip .vz* atau .vz*.zip di server, dan mendukung mode inspect, download, atau publish ke mirror publik yang dipilih.',
        bodyEn:
          'Verifies the 6-matrix protection rules of an allowlisted VZ Desk or VZ Library (*.vz.gay) share URL, packages it as .vz* or .vz*.zip, and supports inspect, download, or publish across selected public mirrors.',
        examples: [
          {
            lang: 'curl',
            label: 'cURL',
            code: `curl -X POST https://shares.vz.gay/api/v1/vz-package/from-url \\
  -H "Authorization: Bearer vzs_YOUR_API_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{
    "url": "https://docs.vz.gay/s/panduan-publik-2026",
    "action": "publish",
    "wrapVzZip": true,
    "includeSourceUrl": true,
    "hostIds": ["vzfiles", "catbox", "gofile"]
  }'`,
          },
          {
            lang: 'javascript',
            label: 'JavaScript',
            code: `const res = await fetch('https://shares.vz.gay/api/v1/vz-package/from-url', {
  method: 'POST',
  headers: {
    Authorization: 'Bearer vzs_YOUR_API_TOKEN',
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    url: 'https://docs.vz.gay/s/panduan-publik-2026',
    action: 'inspect',
  }),
});
const { inspection, fileName, wrappedFileName } = await res.json();
console.log(inspection.allowedToUpload, fileName, wrappedFileName);`,
          },
          {
            lang: 'python',
            label: 'Python',
            code: `import requests

res = requests.post(
    'https://shares.vz.gay/api/v1/vz-package/from-url',
    headers={'Authorization': 'Bearer vzs_YOUR_API_TOKEN'},
    json={
        'url': 'https://docs.vz.gay/s/panduan-publik-2026',
        'action': 'inspect',
    },
)
print(res.json()['inspection']['matrix'])`,
          },
        ],
        responseJson: `{
  "sourceLabel": "VZ Docs",
  "fileName": "panduan-publik-2026.vzdoc",
  "wrappedFileName": "panduan-publik-2026.vzdoc.zip",
  "fileSizeBytes": 1842,
  "inspection": {
    "allowedToUpload": true,
    "checksumVerified": true,
    "matrix": {
      "view": true,
      "comments": false,
      "edit": false,
      "download": true,
      "copy": true,
      "createShortcuts": true
    }
  }
}`,
      },
    ],
  },
  {
    slug: 'link-checker-failover',
    groupId: 'api-publik',
    groupLabelId: 'Referensi Public REST API',
    groupLabelEn: 'Public REST API Reference',
    titleId: 'Link-Checker & Auto-Failover',
    titleEn: 'Link-Checker & Auto-Failover',
    summaryId:
      'Picu pemeriksaan status HTTP seluruh mirror dalam sebuah bundel dan resolusi otomatis menuju mirror tercepat yang masih aktif.',
    summaryEn:
      'Trigger live HTTP health verification across all mirrors in a bundle and automatically resolve the fastest healthy mirror.',
    sections: [
      {
        id: 'cek-tautan',
        titleId: 'POST /api/v1/shares/:slug/check — Cek Kesehatan Mirror',
        titleEn: 'POST /api/v1/shares/:slug/check — Check Mirror Health',
        method: 'POST',
        endpoint: '/api/v1/shares/:slug/check',
        bodyId:
          'Melakukan pemeriksaan HTTP paralel ke setiap mirror dalam bundel, mencatat kode status (200, 404, 410, 429) serta latensi (ms), lalu memperbarui peringkat auto-failover.',
        bodyEn:
          'Runs parallel HTTP checks across every mirror in the bundle, recording status codes (200, 404, 410, 429) and latency in milliseconds, then refreshes the auto-failover ranking.',
        examples: [
          {
            lang: 'curl',
            label: 'cURL',
            code: `curl -X POST https://shares.vz.gay/api/v1/shares/vz-design-kit-2026/check`,
          },
          {
            lang: 'javascript',
            label: 'JavaScript',
            code: `const res = await fetch('https://shares.vz.gay/api/v1/shares/vz-design-kit-2026/check', {
  method: 'POST',
});
const { bundle } = await res.json();`,
          },
          {
            lang: 'python',
            label: 'Python',
            code: `import requests
res = requests.post('https://shares.vz.gay/api/v1/shares/vz-design-kit-2026/check')
print(res.json()['bundle']['health'])`,
          },
        ],
      },
      {
        id: 'resolusi-failover',
        titleId: 'GET /api/v1/shares/:slug/resolve — Resolusi Auto-Failover',
        titleEn: 'GET /api/v1/shares/:slug/resolve — Auto-Failover Resolver',
        method: 'GET',
        endpoint: '/api/v1/shares/:slug/resolve',
        bodyId:
          'Mengembalikan mirror terbaik yang sedang aktif dalam format JSON (atau menambahkan ?redirect=1 untuk langsung mengarahkan pengunduh ke mirror tercepat yang aktif).',
        bodyEn:
          'Returns the highest-ranked active mirror in JSON (or pass ?redirect=1 to immediately redirect the downloader to the fastest active mirror).',
        queryParams: [
          { name: 'redirect', type: '1 | 0', descId: 'Gunakan 1 untuk pengalihan 302 langsung ke mirror terbaik', descEn: 'Set to 1 to return an HTTP 302 redirect to the active mirror' },
          { name: 'password', type: 'string', descId: 'Sandi bundel jika bundel terproteksi', descEn: 'Bundle passphrase when password protection is enabled' },
        ],
        responseJson: `{
  "slug": "vz-design-kit-2026",
  "resolved": {
    "hostName": "Catbox",
    "url": "https://catbox.moe/",
    "httpStatus": 200,
    "latencyMs": 138
  },
  "fallbackCount": 2
}`,
      },
    ],
  },
];

export function getDocPage(slug: string): DocPage {
  return PUBLIC_DOCS_PAGES.find((p) => p.slug === slug) ?? PUBLIC_DOCS_PAGES[0];
}
