import type { MetadataRoute } from 'next';
import { HOST_CATALOG_STATS } from '@/lib/hosts-registry';
import { VZ_ECOSYSTEM_FORMATS } from '@/lib/vz-package-guard';

export default function manifest(): MetadataRoute.Manifest {
  const vzExtensions = VZ_ECOSYSTEM_FORMATS.map((f) => f.extension).filter(
    (ext) => !ext.endsWith('.json')
  );

  return {
    id: '/',
    name: 'VZ Shares — Multi-Mirror File Sharing & Auto-Failover',
    short_name: 'VZ Shares',
    description: `Sebarkan berkas paralel ke VZ Files & ${HOST_CATALOG_STATS.total}+ mirror publik dalam satu tautan ringkas dengan Cron Link-Checker dan Auto-Failover.`,
    lang: 'id',
    dir: 'ltr',
    start_url: '/?source=pwa',
    scope: '/',
    display: 'standalone',
    display_override: ['window-controls-overlay', 'standalone', 'minimal-ui'],
    orientation: 'any',
    background_color: '#0B0E14',
    theme_color: '#2563EB',
    categories: ['utilities', 'productivity'],
    launch_handler: {
      client_mode: ['focus-existing', 'auto'],
    },
    icons: [
      {
        src: '/pwa-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-maskable-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
    ],
    shortcuts: [
      {
        name: 'Unggah Berkas Paralel',
        short_name: 'Unggah',
        description: 'Buka workbench unggahan multi-mirror langsung',
        url: '/?mode=file',
        icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Direktori 841+ Mirror',
        short_name: 'Daftar Mirror',
        description: 'Cari dan atur API key endpoint mirror publik',
        url: '/hosts',
        icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Bundel & Cron Link Checker',
        short_name: 'Bundel',
        description: 'Pantau status tautan mirror dan failover aktif',
        url: '/bundles',
        icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
      },
    ],
    share_target: {
      action: '/share-target',
      method: 'POST',
      enctype: 'multipart/form-data',
      params: {
        title: 'title',
        text: 'text',
        url: 'url',
        files: [
          {
            name: 'files',
            accept: ['*/*'],
          },
        ],
      },
    },
    file_handlers: [
      {
        action: '/',
        accept: {
          'application/vnd.vzshares.package': vzExtensions,
          'application/octet-stream': ['.vzdoc', '.vzsheet', '.vzslide', '.vzcanvas', '.vzdesk'],
        },
      },
    ],
  };
}
