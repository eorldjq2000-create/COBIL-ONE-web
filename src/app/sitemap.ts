import { MetadataRoute } from 'next'

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = 'https://cobil-one.com'
  const languages = ['ko', 'en', 'ja', 'zh']
  
  // COBIL-ONE 8 Core Modules
  const coreModules = [
    '', // Root (Landing)
    '/scm',
    '/production',
    '/warehouse',
    '/finance',
    '/crm',
    '/hr',
    '/collaboration'
  ]

  const sitemapEntries: MetadataRoute.Sitemap = []

  coreModules.forEach(module => {
    const url = `${baseUrl}${module}`
    
    // Add default URL
    sitemapEntries.push({
      url,
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: module === '' ? 1 : 0.8,
    })

    // Add localized URLs
    languages.forEach(lang => {
      sitemapEntries.push({
        url: `${baseUrl}/${lang}${module}`,
        lastModified: new Date(),
        changeFrequency: 'weekly',
        priority: module === '' ? 0.9 : 0.7,
      })
    })
  })

  return sitemapEntries
}
