/**
 * 화이트라벨 및 로컬 설치판(On-Premise) 전환을 위한 단일 브랜드 설정 모듈
 * 환경변수(NEXT_PUBLIC_BRAND_*) -> 기본값(COBIL-ONE) 순으로 값을 결정하며,
 * 클라이언트/서버 공용으로 사용되므로 민감 정보는 포함하지 않습니다.
 */

export interface BrandAssets {
  logo: string;
  logoTransparent: string;
  logoWhite: string;
  favicon: string;
  appIcon192: string;
  appIcon512: string;
  ogImage: string;
}

export interface BrandBusiness {
  corpName: string;
  ceoName: string;
  bizNum: string;
  address: string;
  mailOrderReportNumber: string;
  csPhone: string;
  csEmail: string;
  csHours: string;
}

export interface BrandSeo {
  descriptionKo: string;
  descriptionEn: string;
  descriptionJa: string;
  descriptionZh: string;
  titleKo: string;
  titleEn: string;
  titleJa: string;
  titleZh: string;
  titleTemplate: string;
  manifestDescription: string;
  manifestDescriptionEn: string;
  keywords: string[];
}

export interface BrandConfig {
  name: string;
  nameKo: string;
  shortName: string;
  companyName: string;
  erpLabel: string;
  domain: string;
  siteUrl: string;
  csPhone: string;
  csEmail: string;
  assets: BrandAssets;
  business: BrandBusiness;
  seo: BrandSeo;
}

export const DEFAULT_BRAND: BrandConfig = {
  name: 'COBIL-ONE',
  nameKo: '코빌원',
  shortName: 'COBIL',
  companyName: '코빌(COBIL)',
  erpLabel: 'COBIL ERP',
  domain: 'cobilone.cobil.kr',
  siteUrl: 'https://cobilone.cobil.kr',
  csPhone: '010-9275-9991',
  csEmail: 'eorldjq2000@gmail.com',
  assets: {
    logo: '/logo.png',
    logoTransparent: '/logo_transparent.png',
    logoWhite: '/logo_transparent_white.png',
    favicon: '/favicon.ico',
    appIcon192: '/icon-192x192.png',
    appIcon512: '/icon-512x512.png',
    ogImage: '/logo.png',
  },
  business: {
    corpName: '코빌(COBIL)',
    ceoName: '정지우',
    bizNum: '143-29-02140',
    address: '부산광역시 사상구 백양대로 880, 113동 501호(모라동, 우신아파트)',
    mailOrderReportNumber: '제 2026-부산사상구-0315 호',
    csPhone: '010-9275-9991',
    csEmail: 'eorldjq2000@gmail.com',
    csHours: '평일 10시~17시 (주말 및 공휴일 휴무)',
  },
  seo: {
    descriptionKo:
      '코빌원은 재고/SCM부터 영업, 인사(HR), 재무회계, MES 생산관리까지 기업의 모든 프로세스를 한 번에 관리하는 차세대 AI 통합 ERP 솔루션입니다. 글로벌 스탠다드 B2B SaaS로 비즈니스를 혁신하세요.',
    descriptionEn:
      'COBIL-ONE is a next-generation AI integrated ERP solution that manages all enterprise processes at once, from inventory/SCM to sales, HR, finance, and MES production management. Innovate your business with a global standard B2B SaaS.',
    descriptionJa:
      'COBIL-ONEは、在庫/SCMから営業、人事(HR)、財務会計、MES生産管理まで、企業のあらゆるプロセスを一度に管理する次世代AI統合ERPソリューションです。グローバル標準のB2B SaaSでビジネスを革新します。',
    descriptionZh:
      'COBIL-ONE是下一代AI综合ERP解决方案，可一次性管理从库存/SCM到销售、人力资源(HR)、财务会计和MES生产管理的所有企业流程。用全球标准的B2B SaaS创新您的业务。',
    titleKo: '코빌원 (COBIL-ONE) - 글로벌 AI 기반 통합 ERP & SCM·MES 솔루션',
    titleEn: 'COBIL-ONE - Global AI-driven Integrated ERP & SCM/MES Solution',
    titleJa: 'COBIL-ONE - グローバルAI搭載統合ERP ＆ SCM・MESソリューション',
    titleZh: 'COBIL-ONE - 全球AI驱动的综合ERP及SCM/MES解决方案',
    titleTemplate: '%s | 코빌원 (COBIL-ONE)',
    manifestDescription: '코빌원 엔터프라이즈 플랫폼',
    manifestDescriptionEn: 'Global AI-driven Integrated ERP & SCM/MES Solution',
    keywords: [
      'COBIL-ONE', '코빌원', 'ERP', 'AI ERP', '통합 ERP', 'SCM', '재고관리', 'MES', '생산관리',
      '인사관리', 'HRM', '회계프로그램', '재무회계', '전자결재', 'B2B SaaS', '스마트공장',
      'Enterprise Resource Planning', 'Cloud ERP', 'Inventory Management',
    ],
  },
};

function extractDomain(url: string, fallback: string): string {
  try {
    const parsed = new URL(url);
    return parsed.hostname || fallback;
  } catch {
    return fallback;
  }
}

/**
 * 브랜드 설정을 획득합니다.
 * 환경변수(NEXT_PUBLIC_BRAND_*) -> 기본값 순으로 결정하며,
 * 멀티 테넌시 또는 회사별 DB 값 주입을 위해 companyOverride 인자를 지원합니다.
 */
export function getBrand(companyOverride?: Partial<BrandConfig>): BrandConfig {
  const envSiteUrl = process.env.NEXT_PUBLIC_BRAND_SITE_URL || process.env.NEXT_PUBLIC_SITE_URL;
  const siteUrl = envSiteUrl || DEFAULT_BRAND.siteUrl;
  const domain = process.env.NEXT_PUBLIC_BRAND_DOMAIN || extractDomain(siteUrl, DEFAULT_BRAND.domain);

  const envBrand: BrandConfig = {
    ...DEFAULT_BRAND,
    name: process.env.NEXT_PUBLIC_BRAND_NAME || DEFAULT_BRAND.name,
    nameKo: process.env.NEXT_PUBLIC_BRAND_NAME_KO || DEFAULT_BRAND.nameKo,
    shortName: process.env.NEXT_PUBLIC_BRAND_SHORT_NAME || DEFAULT_BRAND.shortName,
    companyName: process.env.NEXT_PUBLIC_BRAND_COMPANY_NAME || DEFAULT_BRAND.companyName,
    erpLabel: process.env.NEXT_PUBLIC_BRAND_ERP_LABEL || DEFAULT_BRAND.erpLabel,
    siteUrl,
    domain,
    csPhone: process.env.NEXT_PUBLIC_BRAND_CS_PHONE || DEFAULT_BRAND.csPhone,
    csEmail: process.env.NEXT_PUBLIC_BRAND_CS_EMAIL || DEFAULT_BRAND.csEmail,
    assets: {
      ...DEFAULT_BRAND.assets,
      logo: process.env.NEXT_PUBLIC_BRAND_LOGO_URL || DEFAULT_BRAND.assets.logo,
      logoTransparent: process.env.NEXT_PUBLIC_BRAND_LOGO_TRANSPARENT_URL || DEFAULT_BRAND.assets.logoTransparent,
      logoWhite: process.env.NEXT_PUBLIC_BRAND_LOGO_WHITE_URL || DEFAULT_BRAND.assets.logoWhite,
      favicon: process.env.NEXT_PUBLIC_BRAND_FAVICON_URL || DEFAULT_BRAND.assets.favicon,
    },
    business: {
      ...DEFAULT_BRAND.business,
      corpName: process.env.NEXT_PUBLIC_BRAND_COMPANY_NAME || DEFAULT_BRAND.business.corpName,
      csPhone: process.env.NEXT_PUBLIC_BRAND_CS_PHONE || DEFAULT_BRAND.business.csPhone,
      csEmail: process.env.NEXT_PUBLIC_BRAND_CS_EMAIL || DEFAULT_BRAND.business.csEmail,
    },
    seo: {
      ...DEFAULT_BRAND.seo,
      descriptionKo: process.env.NEXT_PUBLIC_BRAND_DESCRIPTION_KO || DEFAULT_BRAND.seo.descriptionKo,
    },
  };

  if (!companyOverride) {
    return envBrand;
  }

  return {
    ...envBrand,
    ...companyOverride,
    assets: { ...envBrand.assets, ...(companyOverride.assets || {}) },
    business: { ...envBrand.business, ...(companyOverride.business || {}) },
    seo: { ...envBrand.seo, ...(companyOverride.seo || {}) },
  };
}

export const brandConfig = getBrand();
