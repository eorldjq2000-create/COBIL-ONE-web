import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sellerEnvironment as env, sellerEnvNames } from './sellerFixtures';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (key: string) => key }) }));

const baseline = JSON.parse(readFileSync(new URL('./fixtures/defaultDocuments.json', import.meta.url), 'utf8'));

async function loadDocuments() {
  const { BUSINESS_INFO } = await import('../businessInfo');
  const { DPA_TEXT } = await import('../dpaText');
  const { POLICY_CONTENTS } = await import('@/components/PolicyModal');
  return { BUSINESS_INFO, DPA_TEXT, POLICY_CONTENTS };
}

beforeEach(() => {
  vi.resetModules();
  for (const name of sellerEnvNames) vi.stubEnv(name, undefined);
});
afterEach(() => vi.unstubAllEnvs());

describe('공개 판매자 설정', () => {
  it('설정하지 않은 기본 사업자와 문서의 문자열을 한 글자도 바꾸지 않는다', async () => {
    const { BUSINESS_INFO, DPA_TEXT, POLICY_CONTENTS } = await loadDocuments();
    expect(BUSINESS_INFO).toEqual(baseline.businessInfo);
    expect(DPA_TEXT).toBe(baseline.dpa);
    expect(POLICY_CONTENTS).toEqual(baseline.policies);
  });

  it('모든 사업자 표시 항목을 공개 환경설정에서 읽는다', async () => {
    for (const name of sellerEnvNames) vi.stubEnv(name, env[name]);
    const { BUSINESS_INFO } = await loadDocuments();
    expect(BUSINESS_INFO).toEqual({
      companyName: env.NEXT_PUBLIC_SELLER_COMPANY_NAME,
      ceoName: env.NEXT_PUBLIC_SELLER_CEO_NAME,
      businessNumber: env.NEXT_PUBLIC_SELLER_BUSINESS_NUMBER,
      mailOrderReportNumber: env.NEXT_PUBLIC_SELLER_MAIL_ORDER_REPORT_NUMBER,
      address: env.NEXT_PUBLIC_SELLER_ADDRESS,
      customerCenter: {
        phone: env.NEXT_PUBLIC_SELLER_PHONE,
        email: env.NEXT_PUBLIC_SELLER_EMAIL,
        operatingHours: env.NEXT_PUBLIC_SELLER_OPERATING_HOURS,
      },
    });
  });

  it('DPA 수탁자·서비스·고객사 게재용 문안에 같은 판매자 설정을 쓴다', async () => {
    for (const name of sellerEnvNames) vi.stubEnv(name, env[name]);
    const { DPA_TEXT, POLICY_CONTENTS } = await loadDocuments();
    for (const name of ['COMPANY_NAME', 'CEO_NAME', 'BUSINESS_NUMBER', 'ADDRESS', 'EMAIL',
      'SERVICE_NAME', 'SERVICE_SHORT_NAME', 'PRIVACY_URL'] as const) {
      expect(DPA_TEXT).toContain(env[`NEXT_PUBLIC_SELLER_${name}`]);
    }
    expect(POLICY_CONTENTS.dpa).toBe(DPA_TEXT);
    for (const previous of ['코빌(COBIL)', '코빌원', '정지우', '143-29-02140',
      'eorldjq2000@gmail.com', 'cobilone.cobil.kr']) expect(DPA_TEXT).not.toContain(previous);
  });

  it('개인정보 보호책임자와 대표자·고객센터를 섞지 않는다', async () => {
    for (const name of sellerEnvNames) vi.stubEnv(name, env[name]);
    const { POLICY_CONTENTS } = await loadDocuments();
    expect(POLICY_CONTENTS.privacy).toContain(`${env.NEXT_PUBLIC_SELLER_SERVICE_NAME} 개인정보 처리방침`);
    expect(POLICY_CONTENTS.privacy).toContain(`- 성명: ${env.NEXT_PUBLIC_SELLER_CPO_NAME} (${env.NEXT_PUBLIC_SELLER_CPO_TITLE})`);
    expect(POLICY_CONTENTS.privacy).toContain(`- 직책: ${env.NEXT_PUBLIC_SELLER_CPO_POSITION}`);
    expect(POLICY_CONTENTS.privacy).toContain(`- 이메일: ${env.NEXT_PUBLIC_SELLER_CPO_EMAIL}`);
    expect(POLICY_CONTENTS.privacy).toContain(`- 연락처: ${env.NEXT_PUBLIC_SELLER_CPO_PHONE}`);
    expect(POLICY_CONTENTS.privacy).toContain(`이메일(${env.NEXT_PUBLIC_SELLER_CPO_EMAIL})`);
    expect(POLICY_CONTENTS.privacy).not.toContain(env.NEXT_PUBLIC_SELLER_EMAIL);
    expect(POLICY_CONTENTS.terms).toContain(env.NEXT_PUBLIC_SELLER_SERVICE_SHORT_NAME);
    expect(POLICY_CONTENTS.marketing).toContain(env.NEXT_PUBLIC_SELLER_SERVICE_SHORT_NAME);
  });

  it.each(['', ' \t\r\n ', '\u00a0\u3000'])('명시적으로 빈 설정은 미설정으로 공개한다 (%j)', async (value) => {
    for (const name of sellerEnvNames) vi.stubEnv(name, value);
    const { BUSINESS_INFO, DPA_TEXT, POLICY_CONTENTS } = await loadDocuments();
    expect(BUSINESS_INFO).toEqual({
      companyName: '미설정', ceoName: '미설정', businessNumber: '미설정',
      address: '미설정', mailOrderReportNumber: '미설정',
      customerCenter: { phone: '미설정', email: '미설정', operatingHours: '미설정' },
    });
    expect(DPA_TEXT).toContain('수탁자 미설정(대표자 미설정, 사업자등록번호 미설정, 주소 미설정, 전자우편 미설정');
    expect(POLICY_CONTENTS.privacy).toContain('- 성명: 미설정 (미설정)');
    expect(POLICY_CONTENTS.privacy).toContain('- 이메일: 미설정');
    expect(POLICY_CONTENTS.privacy).toContain('- 연락처: 미설정');
  });

  it('기존 BUSINESS_INFO 호출부가 공용 설정의 동일 객체를 참조한다', async () => {
    const { BUSINESS_INFO } = await loadDocuments();
    const { LEGAL_CONFIG } = await import('@/config/legal');
    expect(BUSINESS_INFO).toBe(LEGAL_CONFIG.businessInfo);
  });

  it.each([null, '', ' \t\n ', '\u00a0'])('null과 공백을 빈칸으로 통과시키지 않는다 (%j)', async (value) => {
    const { publicSellerValue } = await import('@/config/legal');
    expect(publicSellerValue(value, '기본값')).toBe('미설정');
    expect(publicSellerValue(undefined, '기본값')).toBe('기본값');
  });

  it('설정값의 바깥 공백만 제거하고 인코딩·대소문자·특수문자는 그대로 쓴다', async () => {
    vi.stubEnv('NEXT_PUBLIC_SELLER_COMPANY_NAME', '  Example %2C <Co> & $&  ');
    const { BUSINESS_INFO, DPA_TEXT } = await loadDocuments();
    expect(BUSINESS_INFO.companyName).toBe('Example %2C <Co> & $&');
    expect(DPA_TEXT).toContain('수탁자 Example %2C <Co> & $&(');
  });

  it('서비스 이름 하나만 바꿔도 약칭에 기존 브랜드가 남지 않는다', async () => {
    vi.stubEnv('NEXT_PUBLIC_SELLER_SERVICE_NAME', 'ExampleERP');
    const { DPA_TEXT, POLICY_CONTENTS } = await loadDocuments();
    expect(DPA_TEXT).not.toContain('코빌원');
    expect(POLICY_CONTENTS.terms).toContain('ExampleERP');
    expect(POLICY_CONTENTS.marketing).toContain('ExampleERP');
  });
});
