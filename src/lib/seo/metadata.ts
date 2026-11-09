import { Metadata } from 'next';
import { getBrand } from '../../config/brand';

const brand = getBrand();
const BASE_URL = brand.siteUrl;

const translations: Record<string, { title: string; description: string }> = {
  ko: {
    title: brand.seo.titleKo,
    description: brand.seo.descriptionKo,
  },
  en: {
    title: brand.seo.titleEn,
    description: brand.seo.descriptionEn,
  },
  ja: {
    title: brand.seo.titleJa,
    description: brand.seo.descriptionJa,
  },
  zh: {
    title: brand.seo.titleZh,
    description: brand.seo.descriptionZh,
  },
};

/**
 * 동적 메타데이터 및 다국어(hreflang) 캐노니컬 매핑 생성기
 */
export function generateLocalizedMetadata(lang: string, path: string = ''): Metadata {
  const currentLang = translations[lang] ? lang : 'ko';
  const t = translations[currentLang];

  const canonicalUrl = `${BASE_URL}/${currentLang}${path}`;

  return {
    title: t.title,
    description: t.description,
    keywords: [
      'ERP', '통합 ERP', 'SCM', 'MES', 'HR', '재무회계', 'B2B SaaS',
      brand.nameKo, brand.name, 'AI ERP', '물류', '영업', '생산관리',
    ],
    alternates: {
      canonical: canonicalUrl,
      languages: {
        'ko': `${BASE_URL}/ko${path}`,
        'en': `${BASE_URL}/en${path}`,
        'ja': `${BASE_URL}/ja${path}`,
        'zh': `${BASE_URL}/zh${path}`,
        'x-default': `${BASE_URL}/ko${path}`,
      },
    },
    openGraph: {
      title: t.title,
      description: t.description,
      url: canonicalUrl,
      siteName: brand.name,
      locale: currentLang,
      type: 'website',
      images: [
        {
          url: `${BASE_URL}${brand.assets.ogImage}`,
          width: 1200,
          height: 630,
          alt: t.title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: t.title,
      description: t.description,
      images: [`${BASE_URL}${brand.assets.ogImage}`],
    },
  };
}
