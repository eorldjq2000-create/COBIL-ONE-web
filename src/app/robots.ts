import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/login', '/register', '/terms', '/privacy', '/board/notice'],
        disallow: [
          '/api/',
          '/(crm)/',
          '/*/warehouse/',
          '/*/production/',
          '/*/finance/',
          '/*/hr/',
          '/*/sales/',
          '/*/scm/',
          '/*/settings/',
          '/*/dashboard/',
        ],
      },
      {
        userAgent: ['GPTBot', 'ClaudeBot', 'PerplexityBot', 'Bytespider', 'CCBot'],
        disallow: ['/'],
      },
    ],
    sitemap: 'https://cobil-one.com/sitemap.xml',
  };
}
