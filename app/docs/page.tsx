import type { Metadata } from 'next';
import { DocsShell } from '@/components/docs/DocsShell';
import { PUBLIC_DOCS_PAGES } from '@/lib/public-docs';
import { CANONICAL_ORIGIN } from '@/lib/seo-schema';

const page = PUBLIC_DOCS_PAGES[0];
const title = `${page.titleId} — Dokumentasi Publik VZ Shares`;

export const metadata: Metadata = {
  title,
  description: page.summaryId.slice(0, 160),
  alternates: {
    canonical: `${CANONICAL_ORIGIN}/docs`,
  },
  openGraph: {
    title,
    description: page.summaryId.slice(0, 160),
    url: `${CANONICAL_ORIGIN}/docs`,
    type: 'article',
    images: [{ url: `${CANONICAL_ORIGIN}/api/og?type=brand`, width: 1200, height: 630, type: 'image/png', alt: title }],
  },
};

export default function DocsIndexPage() {
  return <DocsShell page={page} />;
}
