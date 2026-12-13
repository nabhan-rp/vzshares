import { HOST_CATALOG_STATS, type HostCategory, type MirrorHost } from './hosts-registry';

export const CANONICAL_ORIGIN = 'https://shares.vz.gay';
export const ALIAS_ORIGIN = 'https://share.vz.gay';

export interface CategorySeoInfo {
  slug: HostCategory;
  nameId: string;
  nameEn: string;
  descId: string;
  descEn: string;
}

export const CATEGORY_SEO_MAP: Record<HostCategory, CategorySeoInfo> = {
  file: {
    slug: 'file',
    nameId: 'Hosting Berkas Umum',
    nameEn: 'General File Hosting',
    descId:
      'Daftar endpoint hosting berkas permanen dan jangka panjang (VZ Files, Gofile, Pixeldrain, Catbox, VikingFile, Buzzheavier) dengan dukungan paralel & auto-failover.',
    descEn:
      'Permanent and long-retention general file hosts (VZ Files, Gofile, Pixeldrain, Catbox, VikingFile, Buzzheavier) with parallel upload and auto-failover.',
  },
  temp: {
    slug: 'temp',
    nameId: 'Mirror Sementara Cepat',
    nameEn: 'Fast Temporary Mirrors',
    descId:
      'Endpoint unggah instan sementara tanpa akun (Litterbox, TmpFiles, Uguu.se, Filebin, x0.at) untuk distribusi rilis cepat dengan retensi otomatis.',
    descEn:
      'Zero-account ephemeral file mirrors (Litterbox, TmpFiles, Uguu.se, Filebin, x0.at) for fast short-lived distribution.',
  },
  image: {
    slug: 'image',
    nameId: 'Mirror Gambar & Screenshot',
    nameEn: 'Image & Screenshot Hosts',
    descId:
      'Kumpulan host gambar publik (ImgBB, Catbox, Postimages, ImgChest, FreeImage) yang terintegrasi ke bundel multi-mirror VZ Shares.',
    descEn:
      'Public image & screenshot mirrors integrated with VZ Shares multi-mirror bundles and health checks.',
  },
  video: {
    slug: 'video',
    nameId: 'Mirror Video & Media',
    nameEn: 'Video & Media Mirrors',
    descId:
      'Endpoint khusus berkas video dan streaming (StreamTape, Voe.sx, Vidara.so, SaveFiles, Byse.sx, MixDrop) lengkap dengan pemantau status aktif.',
    descEn:
      'Dedicated video & media hosting mirrors (StreamTape, Voe.sx, Vidara.so, SaveFiles, Byse.sx, MixDrop) with live availability tracking.',
  },
  multi: {
    slug: 'multi',
    nameId: 'Multi-Mirror & Cloud Storage',
    nameEn: 'Multi-Mirror & Cloud Drives',
    descId:
      'Integrasi drive permanen & agregator multi-mirror (Google Drive, Dropbox, MEGA, MediaFire, Yandex Disk, OneDrive) dengan satu tautan bundel.',
    descEn:
      'Permanent cloud drives and multi-mirror aggregators (Google Drive, Dropbox, MEGA, MediaFire, Yandex Disk, OneDrive) bundled into one smart URL.',
  },
};

export function buildRootJsonLdGraph() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${CANONICAL_ORIGIN}/#organization`,
        name: 'PT Galeri Langkah Bahagia Yuwana (galbay)',
        alternateName: ['galbay', 'VZ Ecosystem', 'vz.gay'],
        url: 'https://vz.gay',
        sameAs: [
          'https://vz.gay',
          'https://shares.vz.gay',
          'https://files.vz.gay',
          'https://desk.vz.gay',
          'https://convert.vz.gay',
          'https://accounts.vz.gay',
        ],
      },
      {
        '@type': 'WebSite',
        '@id': `${CANONICAL_ORIGIN}/#website`,
        url: CANONICAL_ORIGIN,
        name: 'VZ Shares — Multi-Mirror File Sharing & Auto-Failover',
        alternateName: ['VZ Shares', 'shares.vz.gay', 'share.vz.gay'],
        publisher: { '@id': `${CANONICAL_ORIGIN}/#organization` },
        inLanguage: ['id-ID', 'en-US'],
        potentialAction: {
          '@type': 'SearchAction',
          target: `${CANONICAL_ORIGIN}/hosts?q={search_term_string}`,
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@type': 'WebApplication',
        '@id': `${CANONICAL_ORIGIN}/#webapp`,
        name: 'VZ Shares',
        url: CANONICAL_ORIGIN,
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'All (Windows, macOS, Linux, Android, iOS Web & PWA)',
        browserRequirements: 'Modern HTML5 Browser / Installable PWA',
        publisher: { '@id': `${CANONICAL_ORIGIN}/#organization` },
        description: `Platform distribusi dan berbagi berkas multi-mirror di shares.vz.gay (${HOST_CATALOG_STATS.total}+ endpoint publik, ${HOST_CATALOG_STATS.liveConnectors} konektor langsung, unggahan browser hingga Tanpa Batas >5 GB, Cron Link-Checker, Auto-Failover, dan perlindungan paket .vz* VZ Desk).`,
        featureList: [
          `Parallel fan-out across ${HOST_CATALOG_STATS.total}+ verified mirror endpoints (${HOST_CATALOG_STATS.liveConnectors} live direct connectors)`,
          'Dynamic file size limit matching the smallest selected mirror, unlocking >5 GB & Unlimited direct CORS uploads',
          'Automatic Cron Link-Checker & Latency-Based Auto-Failover resolution (/s/:slug)',
          'VZ Desk (.vz*) 6-Matrix Permission Guardrail & automatic .vz*.zip compatibility wrapper',
          'Multi-OS PWA with Offline App Shell and OS Share Target file receiver',
          'Public REST API v1 (/api/v1/shares, /api/v1/hosts, /api/v1/vz-package/inspect)',
        ],
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
        },
      },
      {
        '@type': 'FAQPage',
        '@id': `${CANONICAL_ORIGIN}/#faq`,
        mainEntity: [
          {
            '@type': 'Question',
            name: 'Apa itu VZ Shares (shares.vz.gay)?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'VZ Shares adalah layanan distribusi dan berbagi berkas multi-mirror bagian dari ekosistem SaaS vz.gay oleh PT Galeri Langkah Bahagia Yuwana (galbay). Satu tautan shares.vz.gay/s/slug (alias 301 share.vz.gay/s/slug) menyebarkan berkas ke VZ Files dan 840+ mirror publik dengan Cron Link-Checker serta auto-failover.',
            },
          },
          {
            '@type': 'Question',
            name: 'Bagaimana batas ukuran berkas di VZ Shares?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Batas ukuran berkas otomatis mengikuti mirror terkecil yang dicentang. Bila Anda memilih mirror unggah langsung tanpa batas seperti VZ Files (files.vz.gay), Gofile, atau VikingFile, Anda dapat mengunggah berkas gigabita (>5 GB hingga Tanpa Batas) langsung dari peramban.',
            },
          },
          {
            '@type': 'Question',
            name: 'Apakah VZ Shares mendukung berkas ekosistem VZ Desk (.vz*)?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Ya. VZ Shares memeriksa matriks perlindungan 6-izin (.vzdoc, .vzsheet, .vzslide, .vzcanvas, .vzdesk, dan 18 ekstensi VZ Desk lainnya): View, Comments, Edit, No Download, Copy, dan Create Shortcuts. Paket dengan izin No Download, No Copy, No Shortcuts, atau Private otomatis diblokir, dan paket legal dapat dibungkus menjadi .vz*.zip untuk mirror ketat.',
            },
          },
        ],
      },
    ],
  };
}

export function buildMirrorJsonLd(host: MirrorHost) {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'VZ Shares', item: CANONICAL_ORIGIN },
          { '@type': 'ListItem', position: 2, name: 'Daftar Mirror', item: `${CANONICAL_ORIGIN}/hosts` },
          {
            '@type': 'ListItem',
            position: 3,
            name: CATEGORY_SEO_MAP[host.category].nameId,
            item: `${CANONICAL_ORIGIN}/hosts/category/${host.category}`,
          },
          { '@type': 'ListItem', position: 4, name: host.name, item: `${CANONICAL_ORIGIN}/hosts/${host.id}` },
        ],
      },
      {
        '@type': 'WebPage',
        name: `${host.name} (${host.domain}) — Upload & Mirror Status · VZ Shares`,
        url: `${CANONICAL_ORIGIN}/hosts/${host.id}`,
        description: `Unggah dan pantau tautan ${host.name} (${host.domain}) di VZ Shares. Batas ukuran ${host.maxSizeLabel}, retensi ${host.retention}, konektor ${host.liveConnector ? 'paralel langsung' : 'bundel tautan'}, dengan auto-failover.`,
        isPartOf: { '@id': `${CANONICAL_ORIGIN}/#website` },
      },
    ],
  };
}

export function buildCategoryJsonLd(cat: CategorySeoInfo) {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'VZ Shares', item: CANONICAL_ORIGIN },
          { '@type': 'ListItem', position: 2, name: 'Daftar Mirror', item: `${CANONICAL_ORIGIN}/hosts` },
          {
            '@type': 'ListItem',
            position: 3,
            name: cat.nameId,
            item: `${CANONICAL_ORIGIN}/hosts/category/${cat.slug}`,
          },
        ],
      },
      {
        '@type': 'CollectionPage',
        name: `${cat.nameId} — Direktori Mirror VZ Shares`,
        url: `${CANONICAL_ORIGIN}/hosts/category/${cat.slug}`,
        description: cat.descId,
        isPartOf: { '@id': `${CANONICAL_ORIGIN}/#website` },
      },
    ],
  };
}
