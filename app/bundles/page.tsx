import type { Metadata } from 'next';
import { BundlesDashboard } from '@/components/BundlesDashboard';
import { CANONICAL_ORIGIN } from '@/lib/seo-schema';
import { getCronSnapshot, listBundles } from '@/lib/shares-store';

export const dynamic = 'force-dynamic';

const title = 'Bundel & Cron Link Checker — Pantau Status Mirror · VZ Shares';
const description =
  'Pantau kesehatan tautan mirror HTTP berkala setiap 30 menit, kelola bundel multi-mirror, dan uji auto-failover di shares.vz.gay.';

export const metadata: Metadata = {
  title,
  description,
  alternates: {
    canonical: `${CANONICAL_ORIGIN}/bundles`,
  },
  openGraph: {
    title,
    description,
    url: `${CANONICAL_ORIGIN}/bundles`,
    type: 'website',
    images: [{ url: `${CANONICAL_ORIGIN}/api/og?type=brand`, width: 1200, height: 630, type: 'image/png', alt: title }],
  },
  twitter: {
    card: 'summary_large_image',
    title,
    description,
    images: [`${CANONICAL_ORIGIN}/api/og?type=brand`],
  },
};

export default function BundlesPage() {
  const initialBundles = listBundles();
  const initialCron = getCronSnapshot();
  return <BundlesDashboard initialBundles={initialBundles} initialCron={initialCron} />;
}
