import type { MetadataRoute } from 'next';
import { MIRROR_HOSTS, type HostCategory } from '@/lib/hosts-registry';
import { PUBLIC_DOCS_PAGES } from '@/lib/public-docs';
import { CANONICAL_ORIGIN } from '@/lib/seo-schema';

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();

  const coreRoutes: MetadataRoute.Sitemap = [
    {
      url: `${CANONICAL_ORIGIN}/`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 1.0,
    },
    {
      url: `${CANONICAL_ORIGIN}/hosts`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: `${CANONICAL_ORIGIN}/bundles`,
      lastModified: now,
      changeFrequency: 'hourly',
      priority: 0.8,
    },
    {
      url: `${CANONICAL_ORIGIN}/docs`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.8,
    },
    ...PUBLIC_DOCS_PAGES.map((doc) => ({
      url: `${CANONICAL_ORIGIN}/docs/${doc.slug}`,
      lastModified: now,
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    })),
  ];

  const categories: HostCategory[] = ['file', 'temp', 'image', 'video', 'multi'];
  const categoryRoutes: MetadataRoute.Sitemap = categories.map((cat) => ({
    url: `${CANONICAL_ORIGIN}/hosts/category/${cat}`,
    lastModified: now,
    changeFrequency: 'daily',
    priority: 0.8,
  }));

  const mirrorRoutes: MetadataRoute.Sitemap = MIRROR_HOSTS.map((host) => ({
    url: `${CANONICAL_ORIGIN}/hosts/${host.id}`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: host.liveConnector ? 0.75 : 0.55,
  }));

  return [...coreRoutes, ...categoryRoutes, ...mirrorRoutes];
}
