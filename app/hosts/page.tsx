import type { Metadata } from 'next';
import { HostsDirectory } from '@/components/HostsDirectory';
import { HOST_CATALOG_STATS } from '@/lib/hosts-registry';
import { CANONICAL_ORIGIN } from '@/lib/seo-schema';

const title = `Direktori ${HOST_CATALOG_STATS.total}+ Endpoint Mirror Publik · VZ Shares`;
const description = `Jelajahi ${HOST_CATALOG_STATS.total}+ endpoint mirror publik gabungan dari VZ Files, PolyUploader, z-o-o-m.eu, dan Mirrored.to dengan batas ukuran hingga Tanpa Batas & status 12 jam.`;
const ogUrl = `${CANONICAL_ORIGIN}/api/og?type=brand`;

export const metadata: Metadata = {
  title,
  description,
  alternates: {
    canonical: `${CANONICAL_ORIGIN}/hosts`,
    languages: {
      id: `${CANONICAL_ORIGIN}/hosts`,
      en: `${CANONICAL_ORIGIN}/hosts?lang=en`,
      'x-default': `${CANONICAL_ORIGIN}/hosts`,
    },
  },
  openGraph: {
    title,
    description,
    url: `${CANONICAL_ORIGIN}/hosts`,
    type: 'website',
    images: [{ url: ogUrl, width: 1200, height: 630, type: 'image/png', alt: title }],
  },
  twitter: {
    card: 'summary_large_image',
    title,
    description,
    images: [ogUrl],
  },
};

export default function HostsPage() {
  return <HostsDirectory />;
}
