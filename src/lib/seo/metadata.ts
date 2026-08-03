import { Metadata } from 'next';

const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://cobil-one.com';

const translations: Record<string, { title: string; description: string }> = {
  ko: {
    title: '코빌원 (COBIL-ONE) - 글로벌 AI 기반 통합 ERP & SCM·MES 솔루션',
    description: '코빌원은 재고/SCM부터 영업, 인사(HR), 재무회계, MES 생산관리까지 기업의 모든 프로세스를 한 번에 관리하는 차세대 AI 통합 ERP 솔루션입니다. 글로벌 스탠다드 B2B SaaS로 비즈니스를 혁신하세요.',
  },
  en: {
    title: 'COBIL-ONE - Global AI-driven Integrated ERP & SCM/MES Solution',
    description: 'COBIL-ONE is a next-generation AI integrated ERP solution that manages all enterprise processes at once, from inventory/SCM to sales, HR, finance, and MES production management. Innovate your business with a global standard B2B SaaS.',
  },
  ja: {
    title: 'COBIL-ONE - グローバルAI搭載統合ERP ＆ SCM・MESソリューション',
    description: 'COBIL-ONEは、在庫/SCMから営業、人事(HR)、財務会計、MES生産管理まで、企業のあらゆるプロセスを一度に管理する次世代AI統合ERPソリューションです。グローバル標準のB2B SaaSでビジネスを革新します。',
  },
  zh: {
    title: 'COBIL-ONE - 全球AI驱动的综合ERP及SCM/MES解决方案',
    description: 'COBIL-ONE是下一代AI综合ERP解决方案，可一次性管理从库存/SCM到销售、人力资源(HR)、财务会计和MES生产管理的所有企业流程。用全球标准的B2B SaaS创新您的业务。',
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
    keywords: ['ERP', '통합 ERP', 'SCM', 'MES', 'HR', '재무회계', 'B2B SaaS', '코빌원', 'COBIL-ONE', 'AI ERP', '물류', '영업', '생산관리'],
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
      siteName: 'COBIL-ONE',
      locale: currentLang,
      type: 'website',
      images: [
        {
          url: `${BASE_URL}/og-image-${currentLang}.png`,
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
      images: [`${BASE_URL}/og-image-${currentLang}.png`],
    },
  };
}
