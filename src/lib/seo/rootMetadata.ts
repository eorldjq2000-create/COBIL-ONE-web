import type { Metadata } from 'next';

export const ROOT_TITLE_TEMPLATE = '%s | 코빌원 (COBIL-ONE)';

const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://cobilone.cobil.kr';

export const rootMetadata: Metadata = {
  metadataBase: new URL(BASE_URL),
  description: '코빌원은 재고/SCM부터 영업, 인사(HR), 재무회계, MES 생산관리까지 기업의 모든 프로세스를 한 번에 관리하는 차세대 AI 통합 ERP 솔루션입니다. 글로벌 스탠다드 B2B SaaS로 비즈니스를 혁신하세요.',
  keywords: [
    'COBIL-ONE', '코빌원', 'ERP', 'AI ERP', '통합 ERP', 'SCM', '재고관리', 'MES', '생산관리',
    '인사관리', 'HRM', '회계프로그램', '재무회계', '전자결재', 'B2B SaaS', '스마트공장',
    'Enterprise Resource Planning', 'Cloud ERP', 'Inventory Management'
  ],
  authors: [{ name: 'COBIL Team', url: BASE_URL }],
  creator: 'COBIL-ONE',
  publisher: 'COBIL-ONE',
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
    siteName: 'COBIL-ONE',
    title: '코빌원 (COBIL-ONE) - 글로벌 AI 기반 통합 ERP & SCM·MES 솔루션',
    description: '차세대 AI 통합 ERP 솔루션 코빌원. 재고, 영업, 인사, 회계, MES를 단 하나의 플랫폼에서.',
    images: [
      {
        url: `${BASE_URL}/logo.png`,
        width: 1200,
        height: 630,
        alt: 'COBIL-ONE AI Integrated ERP Platform',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: '코빌원 (COBIL-ONE) - 글로벌 AI 기반 통합 ERP',
    description: '차세대 AI 통합 ERP 솔루션 코빌원. 글로벌 스탠다드 B2B SaaS.',
    images: [`${BASE_URL}/logo.png`],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: '코빌원 (COBIL-ONE)',
  },
  icons: {
    icon: '/favicon.ico',
    shortcut: '/favicon.ico',
    apple: '/icon-192x192.png',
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
