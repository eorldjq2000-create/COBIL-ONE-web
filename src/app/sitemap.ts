import type { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = 'https://cobil-one.com';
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
