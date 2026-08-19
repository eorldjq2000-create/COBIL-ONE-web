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
    ],
    sitemap: `${process.env.NEXT_PUBLIC_SITE_URL || 'https://cobilone.cobil.kr'}/sitemap.xml`,
  };
}
