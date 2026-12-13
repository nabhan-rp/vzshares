import type { Metadata } from 'next';
import { DocsShell } from '@/components/docs/DocsShell';
import { getDocPage } from '@/lib/public-docs';
import { CANONICAL_ORIGIN } from '@/lib/seo-schema';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const page = getDocPage(slug);
  const title = `${page.titleId} — Dokumentasi Publik VZ Shares`;
  const canonicalUrl = `${CANONICAL_ORIGIN}/docs/${page.slug}`;
  const ogImg =
    page.slug === 'vz-ecosystem'
      ? `${CANONICAL_ORIGIN}/api/og?type=vz`
      : `${CANONICAL_ORIGIN}/api/og?type=brand`;

  return {
    title,
    description: page.summaryId.slice(0, 160),
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title,
      description: page.summaryId.slice(0, 160),
      url: canonicalUrl,
      type: 'article',
      images: [{ url: ogImg, width: 1200, height: 630, type: 'image/png', alt: title }],
    },
  };
}

export default async function DocsSlugPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const page = getDocPage(slug);
  return <DocsShell page={page} />;
}
