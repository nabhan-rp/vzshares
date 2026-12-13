import type { MetadataRoute } from 'next';
import { CANONICAL_ORIGIN } from '@/lib/seo-schema';

export default function robots(): MetadataRoute.Robots {
  const disallowedPrivate = [
    '/s/',
    '/api/auth/',
    '/api/v1/account/',
    '/api/v1/uploads/',
    '/api/cron/',
    '/offline',
    '/share-target',
  ];

  return {
    rules: [
      {
        userAgent: '*',
        allow: [
          '/',
          '/hosts',
          '/hosts/',
          '/bundles',
          '/docs',
          '/docs/',
          '/llms',
          '/llms.txt',
          '/llms-full',
          '/llms-full.txt',
          '/llvm',
          '/llvm.txt',
          '/llvm-full',
          '/llvm-full.txt',
        ],
        disallow: disallowedPrivate,
      },
      {
        userAgent: [
          'GPTBot',
          'ChatGPT-User',
          'OAI-SearchBot',
          'ClaudeBot',
          'PerplexityBot',
          'Google-Extended',
          'Applebot-Extended',
        ],
        allow: [
          '/',
          '/hosts',
          '/hosts/',
          '/docs',
          '/docs/',
          '/llms',
          '/llms.txt',
          '/llms-full',
          '/llms-full.txt',
          '/llvm',
          '/llvm.txt',
          '/llvm-full',
          '/llvm-full.txt',
        ],
        disallow: disallowedPrivate,
      },
    ],
    sitemap: `${CANONICAL_ORIGIN}/sitemap.xml`,
    host: CANONICAL_ORIGIN,
  };
}
