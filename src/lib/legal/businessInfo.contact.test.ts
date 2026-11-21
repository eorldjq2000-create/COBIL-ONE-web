import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { BUSINESS_INFO } from '@/lib/legal/businessInfo';
import { generateJsonLdData } from '@/lib/seo/jsonld';
import JsonLd from '@/components/seo/JsonLd';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({
    collection: () => ({
      doc: () => ({
        get: async () => ({
          exists: true,
          data: () => ({ priceCore: 99000, email: 'old@x.com', contact: '010-0000-0000' }),
        }),
      }),
    }),
  }),
}));

// 제외: src/app/api/auth/recover-account/route.ts (:84 권한 확인), src/lib/legal/dpaText.ts, docs/legal/DPA_v1_source.md
const FILES = [
  'src/lib/legal/businessInfo.ts',
  'src/config/legal.ts',
  'src/config/brand.ts',
  'src/components/Footer.tsx',
  'src/components/legal/RefundContent.tsx',
  'src/components/PolicyModal.tsx',
  'src/components/QuotationTemplate.tsx',
  'src/components/billing/PaymentConfirmationDoc.tsx',
  'src/components/FAQChatbot.tsx',
  'apps/admin/src/components/FAQChatbot.tsx',
  'src/components/landing-v2/sections/FinalCtaFooter.tsx',
  'src/components/seo/JsonLd.tsx',
  'src/lib/seo/jsonld.ts',
  'src/locales/ko.json',
  'src/locales/en.json',
  'src/locales/ja.json',
  'src/locales/zh.json',
  'public/locales/en.json',
  'ko_extracted.json',
] as const;

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

describe('ONE-CONTACT1-MYDB 공개 연락처 정리', () => {
  it.each(FILES)('%s 에 전화번호·구 이메일이 없다', (rel) => {
    const content = read(rel);
    expect(content).not.toContain('010-9275-9991');
    expect(content).not.toContain('010-5635-7776');
    expect(content).not.toContain('eorldjq2000@gmail.com');
  });

  it('BUSINESS_INFO.customerCenter 는 codingbuilder@cobil.kr 만 갖고 phone 이 없다', () => {
    expect(BUSINESS_INFO.customerCenter.email).toBe('codingbuilder@cobil.kr');
    expect('phone' in BUSINESS_INFO.customerCenter).toBe(false);
  });

  it('JsonLd.tsx 는 codingbuilder@cobil.kr 를 쓰고 구 연락처·DB email/contact 참조가 없다', () => {
    const src = read('src/components/seo/JsonLd.tsx');
    expect(src).toContain('codingbuilder@cobil.kr');
    expect(src).not.toContain('contact@cobil.kr');
    expect(src).not.toContain('+82-2-1234-5678');
    expect(src).not.toContain('data?.email');
    expect(src).not.toContain('data?.contact');
  });

  it('jsonld.ts 는 telephone 이 없고 generateJsonLdData 결과에도 telephone 이 없다', () => {
    const src = read('src/lib/seo/jsonld.ts');
    expect(src).not.toContain('telephone');
    const json = JSON.stringify(generateJsonLdData({ lang: 'ko', price: 10000, email: 'codingbuilder@cobil.kr' }));
    expect(json).not.toContain('telephone');
    expect(json).toContain('codingbuilder@cobil.kr');
  });

  it('JsonLd({ lang: "ko" }) 는 DB email/contact 를 무시하고 codingbuilder@cobil.kr 를 출력한다', async () => {
    const jsx = await JsonLd({ lang: 'ko' });
    const html: string = jsx.props.dangerouslySetInnerHTML.__html;
    expect(html).toContain('codingbuilder@cobil.kr');
    expect(html).not.toContain('old@x.com');
    expect(html).not.toContain('010-0000-0000');
    expect(html).not.toContain('telephone');
  });

  it('PGR139: 전화 항목이 설정·화면 원천에 남아 있지 않다', () => {
    for (const rel of [
      'src/config/legal.ts',
      'src/config/brand.ts',
      'src/lib/legal/sellerText.ts',
      'src/components/Footer.tsx',
      'src/components/billing/PaymentConfirmationDoc.tsx',
      'src/components/PolicyModal.tsx',
      'src/components/landing-v2/sections/FinalCtaFooter.tsx',
    ]) {
      expect(read(rel), rel).not.toMatch(/phone/i);
    }
    expect(read('src/components/QuotationTemplate.tsx')).not.toContain('전화');
    expect(read('src/components/legal/RefundContent.tsx')).not.toContain('고객센터: 010');
  });
});
