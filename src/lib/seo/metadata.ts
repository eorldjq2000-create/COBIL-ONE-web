import { Metadata } from 'next';

const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://cobil-one.com';

const translations: Record<string, { title: string; description: string }> = {
  ko: {
    title: '코빌원 (COBIL-ONE) - 글로벌 스마트 자재/SCM 솔루션',
    description: '한 번에 모든 자재관리를 스마트하게. 코빌원으로 수주, 발주, 생산, 입고, 출하까지 완벽하게 관리하세요.',
  },
  en: {
    title: 'COBIL-ONE - Global Smart Material & SCM Solution',
    description: 'Manage all your materials smartly at once. From sales orders to shipping, control everything seamlessly with COBIL-ONE.',
  },
  ja: {
    title: 'COBIL-ONE - グローバルスマート資材・SCMソリューション',
    description: 'すべての資材管理を一度にスマートに。受注から出荷まで、COBIL-ONEで完璧に管理しましょう。',
  },
  zh: {
    title: 'COBIL-ONE - 全球智能材料与SCM解决方案',
    description: '一次性智能管理所有材料。从销售订单到发货，使用COBIL-ONE完美控制一切。',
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
