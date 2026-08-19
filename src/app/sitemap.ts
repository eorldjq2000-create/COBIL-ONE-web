import type { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://cobilone.cobil.kr';
  const publicPaths = [
    '',
    '/ko/login',
    '/en/login',
    '/ko/register',
    '/en/register',
    '/ko/terms',
    '/en/terms',
    '/ko/privacy',
    '/en/privacy',
    '/ko/board/notice',
    '/en/board/notice',
  ];

  return publicPaths.map((path) => ({
    url: `${baseUrl}${path}`,
    lastModified: new Date(),
    changeFrequency: 'weekly',
    priority: path === '' ? 1.0 : 0.8,
  }));
}
