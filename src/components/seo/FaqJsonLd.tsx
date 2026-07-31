import React from 'react';

interface FaqJsonLdProps {
  lang: string;
}

const faqsByLang: Record<string, { q: string; a: string }[]> = {
  ko: [
    { q: '코빌원은 어떤 서비스인가요?', a: '수주부터 출하까지 이어지는 모든 SCM 물류 과정을 한 번에 관리할 수 있는 스마트 ERP 솔루션입니다.' },
    { q: '도입 비용은 어떻게 되나요?', a: '기본 월 10,000원부터 시작하며, 필요한 모듈만 선택하여 합리적인 요금으로 이용할 수 있습니다.' },
  ],
  en: [
    { q: 'What is COBIL-ONE?', a: 'It is a smart ERP solution that manages all SCM logistics processes from order to shipping at once.' },
    { q: 'How much does it cost?', a: 'It starts at 10,000 KRW per month, and you can choose only the modules you need.' },
  ],
  ja: [
    { q: 'COBIL-ONEとは何ですか？', a: '受注から出荷までのすべてのSCM物流プロセスを一度に管理できるスマートERPソリューションです。' },
    { q: '導入費用はいくらですか？', a: '月額10,000ウォンから始まり、必要なモジュールだけを選択して合理的な料金で利用できます。' },
  ],
  zh: [
    { q: '什么是COBIL-ONE？', a: '它是一个智能ERP解决方案，可以一次性管理从订单到发货的所有SCM物流流程。' },
    { q: '费用是多少？', a: '每月10,000韩元起，您可以只选择需要的模块。' },
  ],
};

export default function FaqJsonLd({ lang }: FaqJsonLdProps) {
  const faqs = faqsByLang[lang] || faqsByLang['ko'];

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.a,
      },
    })),
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
    />
  );
}
