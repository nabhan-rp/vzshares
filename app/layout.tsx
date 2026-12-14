import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { AppProviders } from '@/components/AppProviders';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { HOST_CATALOG_STATS } from '@/lib/hosts-registry';
import { buildRootJsonLdGraph, CANONICAL_ORIGIN } from '@/lib/seo-schema';
import './globals.css';

const plusJakartaSans = localFont({
  src: './fonts/plus-jakarta-sans-latin.woff2',
  weight: '500 800',
  display: 'swap',
  variable: '--font-jakarta',
});

const dmSans = localFont({
  src: './fonts/dm-sans-latin.woff2',
  weight: '400 700',
  display: 'swap',
  variable: '--font-dm-sans',
});

const jetbrainsMono = localFont({
  src: './fonts/jetbrains-mono-latin.woff2',
  weight: '400 600',
  display: 'swap',
  variable: '--font-jetbrains',
});

const SITE_TITLE = 'VZ Shares — Multi-Mirror File Sharing & Auto-Failover';
const SITE_DESC = `Distribusikan berkas paralel ke VZ Files & ${HOST_CATALOG_STATS.total}+ endpoint publik lewat satu tautan shares.vz.gay (alias share.vz.gay). Mendukung unggahan >5 GB Tanpa Batas, Cron Link-Checker, Auto-Failover, dan proteksi paket .vz*.`;
const OG_BRAND_URL = `${CANONICAL_ORIGIN}/api/og?type=brand`;

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#0B0E14' },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL(CANONICAL_ORIGIN),
  title: {
    default: SITE_TITLE,
    template: '%s',
  },
  description: SITE_DESC,
  applicationName: 'VZ Shares',
  keywords: [
    'VZ Shares',
    'shares.vz.gay',
    'share.vz.gay',
    'multi-mirror file sharing',
    'parallel file uploader',
    'auto-failover download links',
    'cron link checker',
    'VZ Desk',
    '.vzdoc',
    '.vzsheet',
    'vz.gay',
  ],
  authors: [{ name: 'PT Galeri Langkah Bahagia Yuwana (galbay)', url: 'https://vz.gay' }],
  creator: 'PT Galeri Langkah Bahagia Yuwana (galbay)',
  publisher: 'PT Galeri Langkah Bahagia Yuwana (galbay)',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
      { url: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
      { url: '/icon.svg', type: 'image/svg+xml' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    title: 'VZ Shares',
    statusBarStyle: 'black-translucent',
  },
  alternates: {
    canonical: CANONICAL_ORIGIN,
    languages: {
      id: CANONICAL_ORIGIN,
      en: `${CANONICAL_ORIGIN}/?lang=en`,
      'x-default': CANONICAL_ORIGIN,
    },
  },
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESC,
    url: CANONICAL_ORIGIN,
    siteName: 'VZ Shares',
    locale: 'id_ID',
    alternateLocale: ['en_US'],
    type: 'website',
    images: [
      {
        url: OG_BRAND_URL,
        width: 1200,
        height: 630,
        type: 'image/png',
        alt: 'VZ Shares — Multi-Mirror File Sharing & Auto-Failover',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: SITE_TITLE,
    description: SITE_DESC,
    images: [OG_BRAND_URL],
  },
  robots: {
    index: true,
    follow: true,
  },
};

const DEV_SW_CLEANUP_SCRIPT = `(function(){try{var h=location.hostname;var d=h==='localhost'||h==='127.0.0.1'||h.endsWith('.run.app')||h.endsWith('.local');var f=false;try{f=window.self!==window.top;}catch(_){f=true;}if((d||f)&&'serviceWorker'in navigator){navigator.serviceWorker.getRegistrations().then(function(regs){if(!regs||!regs.length)return;Promise.all(regs.map(function(r){return r.unregister();})).then(function(){if(typeof caches!=='undefined'){return caches.keys().then(function(ks){return Promise.all(ks.filter(function(k){return k.indexOf('vzshares-pwa-')===0;}).map(function(k){return caches.delete(k);}));});}}).finally(function(){try{if(!sessionStorage.getItem('vzshares_sw_purged_v3')){sessionStorage.setItem('vzshares_sw_purged_v3','1');location.reload();}}catch(_){}});});}}catch(_){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const rootJsonLd = buildRootJsonLdGraph();

  return (
    <html
      lang="id"
      className={`dark ${plusJakartaSans.variable} ${dmSans.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <body
        className="flex min-h-screen flex-col bg-white text-slate-900 antialiased dark:bg-[#0B0E14] dark:text-slate-100"
        suppressHydrationWarning
      >
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(rootJsonLd) }}
        />
        <script dangerouslySetInnerHTML={{ __html: DEV_SW_CLEANUP_SCRIPT }} />
        <AppProviders>
          <SiteHeader />
          <main className="flex-1">{children}</main>
          <SiteFooter />
        </AppProviders>
      </body>
    </html>
  );
}
