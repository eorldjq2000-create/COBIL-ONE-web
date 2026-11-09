import { getBrand } from '../../config/brand';

export interface JsonLdDataArgs {
  lang: string;
  price: number;
  contact: string;
  email: string;
}

export function generateJsonLdData({ lang, price, contact, email }: JsonLdDataArgs) {
  const brand = getBrand();
  const BASE_URL = brand.siteUrl;

  const descriptions: Record<string, string> = {
    ko: `${brand.nameKo}은 재고/SCM부터 영업, 인사(HR), 재무회계, MES 생산관리까지 기업의 모든 프로세스를 한 번에 관리하는 차세대 AI 통합 ERP 솔루션입니다.`,
    en: `${brand.name} is a next-generation AI integrated ERP solution that manages all enterprise processes at once, from inventory/SCM to sales, HR, finance, and MES production management.`,
    ja: `${brand.name}は、在庫/SCMから営業、人事(HR)、財務会計、MES生産管理まで、企業のあらゆるプロセスを一度に管理する次世代AI統合ERPソリューションです。`,
    zh: `${brand.name}是下一代AI综合ERP解决方案，可一次性管理从库存/SCM到销售、人力资源(HR)、财务会计和MES生产管理的所有企业流程。`,
  };

  const currentLang = descriptions[lang] ? lang : 'ko';

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${BASE_URL}/#organization`,
        name: brand.name,
        url: BASE_URL,
        logo: `${BASE_URL}${brand.assets.logo}`,
        contactPoint: {
          '@type': 'ContactPoint',
          telephone: contact,
          contactType: 'customer service',
          email: email,
        },
      },
      {
        '@type': 'SoftwareApplication',
        '@id': `${BASE_URL}/#software`,
        name: `${brand.name} AI Integrated ERP`,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'All',
        featureList: [
          'Inventory & WMS (Warehouse Management System)',
          'SCM (Supply Chain Management)',
          'Sales & Trade Management',
          'HR & Payroll Master',
          'Financial & Tax Accounting (IFRS)',
          'MES (Manufacturing Execution System)',
          'Smart Approval Workflow',
          'B2B SaaS Architecture',
          'AI-driven Analytics',
        ],
        offers: {
          '@type': 'Offer',
          price: price.toString(),
          priceCurrency: 'KRW',
        },
        description: descriptions[currentLang],
      },
    ],
  };
}
