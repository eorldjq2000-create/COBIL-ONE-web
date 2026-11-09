import type { Metadata } from 'next';
import { getBrand } from '../../config/brand';

const brand = getBrand();

export const ROOT_TITLE_TEMPLATE = brand.seo.titleTemplate;

const BASE_URL = brand.siteUrl;

export const rootMetadata: Metadata = {
  metadataBase: new URL(BASE_URL),
  description: brand.seo.descriptionKo,
  keywords: brand.seo.keywords,
  authors: [{ name: `${brand.shortName} Team`, url: BASE_URL }],
  creator: brand.name,
  publisher: brand.name,
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  openGraph: {
    type: 'website',
    locale: 'ko_KR',
    alternateLocale: ['en_US', 'ja_JP', 'zh_CN'],
    url: BASE_URL,
    siteName: brand.name,
    title: brand.seo.titleKo,
    description: `차세대 AI 통합 ERP 솔루션 ${brand.nameKo}. 재고, 영업, 인사, 회계, MES를 단 하나의 플랫폼에서.`,
    images: [
      {
        url: `${BASE_URL}${brand.assets.ogImage}`,
        width: 1200,
        height: 630,
        alt: `${brand.name} AI Integrated ERP Platform`,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: `${brand.nameKo} (${brand.name}) - 글로벌 AI 기반 통합 ERP`,
    description: `차세대 AI 통합 ERP 솔루션 ${brand.nameKo}. 글로벌 스탠다드 B2B SaaS.`,
    images: [`${BASE_URL}${brand.assets.ogImage}`],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: `${brand.nameKo} (${brand.name})`,
  },
  icons: {
    icon: brand.assets.favicon,
    shortcut: brand.assets.favicon,
    apple: brand.assets.appIcon192,
  },
  alternates: {
    canonical: BASE_URL,
    languages: {
      'ko-KR': `${BASE_URL}/ko`,
      'en-US': `${BASE_URL}/en`,
      'ja-JP': `${BASE_URL}/ja`,
      'zh-CN': `${BASE_URL}/zh`,
    },
  },
  other: {
    google: 'notranslate'
  }
};

export function mergeRootMetadata(localized: Metadata): Metadata {
  if (typeof localized?.title !== 'string') {
    throw new Error('LOCALIZED_TITLE_REQUIRED');
  }
  return {
    ...rootMetadata,
    ...localized,
    title: {
      absolute: ROOT_TITLE_TEMPLATE.replace('%s', localized.title),
    },
  };
}
