---
intent: "PGR139-CONTACT: 사장님 결정(11-19)대로 공개 전화번호를 전부 지우고 공개 이메일을 codingbuilder@cobil.kr 하나로 통일한다. 설정 원천(legal.ts·brand.ts·billing.ts)·화면·법적 고지·JSON-LD·번역 6개·시험·기본 문서 스냅샷을 한 번에 맞춘다"
risk: medium
base: c7706f73
bundle: "공개 연락처가 설정 원천·화면·번역·시험 스냅샷에 걸쳐 한 결정이라 나누면 스냅샷과 번역 시험이 중간에 깨진다 — 옛 연락처 레인 58cf5d8e 의 명세 시험을 그대로 쓴다"
owns:
  - src/lib/legal/businessInfo.contact.test.ts
  - src/config/legal.ts
  - src/config/brand.ts
  - src/config/billing.ts
  - src/lib/legal/sellerText.ts
  - src/components/Footer.tsx
  - src/components/legal/RefundContent.tsx
  - src/components/billing/PaymentConfirmationDoc.tsx
  - src/components/landing-v2/sections/FinalCtaFooter.tsx
  - src/components/PolicyModal.tsx
  - src/components/QuotationTemplate.tsx
  - src/components/FAQChatbot.tsx
  - src/components/seo/JsonLd.tsx
  - src/lib/seo/jsonld.ts
  - src/locales/ko.json
  - src/locales/en.json
  - src/locales/ja.json
  - src/locales/zh.json
  - public/locales/en.json
  - ko_extracted.json
  - src/config/__tests__/brand.test.ts
  - src/config/billing.test.ts
  - src/lib/seo/__tests__/seoBranding.test.ts
  - src/lib/legal/__tests__/legalPages.test.ts
  - src/lib/legal/__tests__/legalTranslations.test.ts
  - src/lib/legal/__tests__/sellerConfig.test.ts
  - src/lib/legal/__tests__/sellerFixtures.ts
  - src/lib/legal/__tests__/fixtures/defaultDocuments.json
  - src/lib/legal/__tests__/regen.tmp.test.ts
  - .tmp-fixture-diff.mjs
  - REPORT.md
owns_source: "클로드 확인(c7706f73, 11-20). git grep 로 옛 값 5종(010-9275-9991, 010-5635-7776, eorldjq2000@gmail.com, +82-2-1234-5678, contact@cobil.kr)을 전부 찾았다. src 안 원천은 legal.ts:36·37·45·46, brand.ts:66·67·83·84, billing.ts:21, sellerText.ts:13·14, 화면 RefundContent.tsx:90·91·PaymentConfirmationDoc.tsx:117·QuotationTemplate.tsx:31·FAQChatbot.tsx:70, JsonLd.tsx:16·17. 전화를 읽는 곳은 Footer.tsx:31, PaymentConfirmationDoc.tsx:73, FinalCtaFooter.tsx:92(옛 레인 58cf5d8e 가 빠뜨린 곳), PolicyModal.tsx:151, jsonld.ts:34 이고 그 밖에 없다(git grep customerCenter·privacyOfficer·csPhone·textOverrides 로 확인). 번역은 src/locales/{ko,en,ja,zh}.json·public/locales/en.json·루트 ko_extracted.json(public/locales/ko_extracted.json 은 없다). 번역 키가 한국어 원문 그대로라서 코드의 t('…') 문구를 바꾸면 키도 같이 바꿔야 한다(scripts/check_i18n.js 가 ko.json 에 없는 키를 센다). 법무 시험 3개(legalPages·legalTranslations·sellerConfig)는 전화 줄과 운영시간을 같은 줄에서 단언한다 — RefundContent.tsx:90 '고객센터: 010-9275-9991 (평일 10시~17시)' 가 환불 페이지에서 운영시간이 나오는 유일한 줄이라(TermsContent.tsx 에는 없다) 줄을 통째로 지우면 legalPages.test.ts:39·legalTranslations.test.ts:43 의 운영시간 단언이 깨진다 → 전화만 빼고 운영시간 줄로 바꾼다. 기본 문서 스냅샷 src/lib/legal/__tests__/fixtures/defaultDocuments.json 은 최상위 키 businessInfo·policies·dpa·html 한 줄 JSON(JSON.stringify(객체)+개행과 바이트 단위로 같다, 92909바이트)이고 옛 값이 이메일 10곳·010-9275-9991 2곳·010-5635-7776 2곳 들어 있으며 생성 스크립트는 저장소에 없다. 시험 설정: 기본 vitest.config.mts 는 src/**/*.test.ts 만, vitest.ui.config.mts 는 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 를 돈다"
tests_checked:
  - "src/components/seo/__tests__/JsonLd.ui.test.tsx — JsonLd({lang}) 와 serializeJsonLd 만 본다(DB 목의 contact·email 은 안 읽는다). 고치지 않고 그대로 통과해야 한다 → verify 에 넣었다"
  - "src/components/billing/__tests__/paymentStatement.ui.test.tsx:126~ 와 src/app/[lang]/settings/billing/__tests__/pgr55_billing_honest.ui.test.tsx:76~ 는 PaymentConfirmationDoc 을 렌더하지만 전화·이메일 단언이 없다 — 그대로 통과해야 한다 → verify 에 넣었다"
  - "src/components/landing-v2/sections/LandingSections.test.ts:53~63 FinalCtaFooter 렌더 단언(id=footer·COBIL-ONE·143-29-02140·/ko/terms 등)은 전화와 무관하다 — 그대로 통과해야 한다 → verify 에 넣었다"
  - "src/lib/i18n/getDictionary.test.ts 는 번역 파일을 읽는다 — verify 에 넣었다"
  - "scripts/check_i18n.js(npm run check-i18n)가 t('이메일: codingbuilder@cobil.kr')·t('고객센터 운영시간: 평일 10시~17시') 키를 ko.json 에서 찾는다 — §5 에서 키를 바꾸므로 verify 에 넣었다"
verify: npx tsc --noEmit -p . && npm run typecheck:strict && npx vitest run src/lib/legal/businessInfo.contact.test.ts src/lib/legal/__tests__/legalPages.test.ts src/lib/legal/__tests__/legalTranslations.test.ts src/lib/legal/__tests__/sellerConfig.test.ts src/config/__tests__/brand.test.ts src/config/billing.test.ts src/lib/seo/__tests__/seoBranding.test.ts src/components/landing-v2/sections/LandingSections.test.ts src/lib/i18n/getDictionary.test.ts && npx vitest run -c vitest.ui.config.mts src/components/seo/__tests__/JsonLd.ui.test.tsx src/components/billing/__tests__/paymentStatement.ui.test.tsx "src/app/[lang]/settings/billing/__tests__/pgr55_billing_honest.ui.test.tsx" && npm run check-i18n && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/firebase-ratchet.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/error-leak-guard.mjs && npm run lint
attempt: 1
prior_failure:
  - "옛 연락처 레인 58cf5d8e 는 FinalCtaFooter.tsx 를 빠뜨리고 legal.ts·brand.ts 원천을 안 고쳐 병합하지 못했다"
open:
  - "약관·개인정보 처리방침 버전 날짜(src/lib/legal/policyVersions.ts)는 이 계약에서 올리지 않는다 — 방침 문구(책임자 이메일·연락처 줄)가 바뀌므로 버전을 올릴지는 사장님 결정"
---

# PGR139-CONTACT — 공개 전화 삭제, 공개 이메일 codingbuilder@cobil.kr 로 통일

결정(사장님 11-19): 공개 전화번호는 전부 지우고, 공개 이메일은 codingbuilder@cobil.kr 하나, 문의는 cobil.kr. 이 계약은 줄 단위로 "현재 줄 → 바꿀 줄" 을 적었다. 줄 번호는 base c7706f73 기준이므로 같은 파일에서 줄을 지운 뒤에는 번호가 밀린다 — 파일 하나를 고칠 때는 아래 줄부터 위로 고치거나 줄 원문으로 찾는다.

## 할 일

### §1 실패하는 시험 먼저 — 새 파일 `src/lib/legal/businessInfo.contact.test.ts` (아래 그대로)

옛 레인 58cf5d8e 의 명세 시험이다. 검사 대상 목록 FILES 에 `src/config/legal.ts`·`src/config/brand.ts`·`src/components/landing-v2/sections/FinalCtaFooter.tsx` 세 줄을 더했고, 마지막에 PGR139 시험 1개를 더했다. 58cf5d8e 에서 경로가 달라진 곳은 없다(15개 경로 모두 c7706f73 에 있다).

```ts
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
```

파일을 만든 직후 이 파일만 돌린다: `npx vitest run src/lib/legal/businessInfo.contact.test.ts`. 소스를 아직 안 고쳤으므로 아래가 **실패해야** 한다: `src/config/legal.ts`·`src/config/brand.ts`·`src/components/legal/RefundContent.tsx`·`src/components/QuotationTemplate.tsx`·`src/components/billing/PaymentConfirmationDoc.tsx`·`src/components/FAQChatbot.tsx`·`src/locales/ko.json`·`src/locales/en.json`·`src/locales/ja.json`·`src/locales/zh.json`·`public/locales/en.json`·`ko_extracted.json` 의 `it.each` 12건, "BUSINESS_INFO.customerCenter…" 1건, "JsonLd.tsx 는…" 1건, "jsonld.ts 는…" 1건, "JsonLd({ lang…" 1건, "PGR139: 전화 항목…" 1건. 위 목록의 시험이 하나라도 통과하면 코드를 고치지 말고 REPORT.md 에 그 시험 이름을 적고 멈춘다. 실패한 시험 이름 전체를 REPORT.md 에 붙여 둔다.

### §2 설정 원천 (4개 파일)

**`src/config/legal.ts`** — 아래부터 위로 7곳:

- `:61` 지운다: `    phone: override(phone),`
- `:46` 지운다: `    phone: publicSellerValue(process.env.NEXT_PUBLIC_SELLER_CPO_PHONE, '010-5635-7776'),`
- `:45` `    email: publicSellerValue(process.env.NEXT_PUBLIC_SELLER_CPO_EMAIL, 'eorldjq2000@gmail.com'),` → `    email: publicSellerValue(process.env.NEXT_PUBLIC_SELLER_CPO_EMAIL, 'codingbuilder@cobil.kr'),`
- `:37` `      email: publicSellerValue(email, 'eorldjq2000@gmail.com'),` → `      email: publicSellerValue(email, 'codingbuilder@cobil.kr'),`
- `:36` 지운다: `      phone: publicSellerValue(phone, '010-9275-9991'),`
- `:20` 지운다: `const phone = process.env.NEXT_PUBLIC_SELLER_PHONE;`
- `:8` `  customerCenter: { phone: string; email: string; operatingHours: string };` → `  customerCenter: { email: string; operatingHours: string };`

**`src/lib/legal/sellerText.ts`**

- `:13` 지운다: `  ['010-9275-9991', configured.phone],`
- `:14` `  ['eorldjq2000@gmail.com', configured.email],` → `  ['codingbuilder@cobil.kr', configured.email],`

**`src/config/brand.ts`** — 아래부터 위로:

- `:152` `      csEmail: process.env.NEXT_PUBLIC_BRAND_CS_EMAIL || DEFAULT_BRAND.business.csEmail,` 는 그대로 둔다(이메일 환경변수 유지).
- `:151` 지운다: `      csPhone: process.env.NEXT_PUBLIC_BRAND_CS_PHONE || DEFAULT_BRAND.business.csPhone,`
- `:139` 지운다: `    csPhone: process.env.NEXT_PUBLIC_BRAND_CS_PHONE || DEFAULT_BRAND.csPhone,`
- `:84` `    csEmail: 'eorldjq2000@gmail.com',` → `    csEmail: 'codingbuilder@cobil.kr',`
- `:83` 지운다: `    csPhone: '010-9275-9991',`
- `:67` `  csEmail: 'eorldjq2000@gmail.com',` → `  csEmail: 'codingbuilder@cobil.kr',`
- `:66` 지운다: `  csPhone: '010-9275-9991',`
- `:51` 지운다(`BrandConfig` 안): `  csPhone: string;`
- `:23` 지운다(`BrandBusiness` 안): `  csPhone: string;`
- `csEmail` 타입 줄(:24·:52)은 그대로 둔다.

**`src/config/billing.ts:21`** (세금계산서 공급자 기본 이메일) `  email: 'eorldjq2000@gmail.com',` → `  email: 'codingbuilder@cobil.kr',`

### §3 화면·법적 고지 (7개 파일)

- **`src/components/Footer.tsx:31`** 줄 전체를 지운다: `            <p className="mb-2">{t('전화:')} {brand.csPhone || BUSINESS_INFO.customerCenter.phone}</p>` (:32 이메일 줄·:33 운영시간 줄은 그대로).
- **`src/components/legal/RefundContent.tsx`**
  - `:90` `              <p>{withLegalSeller(t('고객센터: 010-9275-9991 (평일 10시~17시)'))}</p>` → `              <p>{withLegalSeller(t('고객센터 운영시간: 평일 10시~17시'))}</p>` (운영시간을 단언하는 시험이 있어 전화만 빼고 이 줄은 남긴다. 번역 키 이름은 §5 에서 같이 바꾼다)
  - `:91` `              <p>{withLegalSeller(t('이메일: eorldjq2000@gmail.com'))}</p>` → `              <p>{withLegalSeller(t('이메일: codingbuilder@cobil.kr'))}</p>`
- **`src/components/billing/PaymentConfirmationDoc.tsx`**
  - `:73` `<p className="col-span-2"><span>{t('고객센터:')}</span> <span>{BUSINESS_INFO.customerCenter.phone} | {BUSINESS_INFO.customerCenter.email}</span></p>` → `<p className="col-span-2"><span>{t('고객센터:')}</span> <span>{BUSINESS_INFO.customerCenter.email}</span></p>` (들여쓰기 16칸 그대로)
  - `:117` 문자열 안의 `고객센터(010-9275-9991)` 를 `고객센터(codingbuilder@cobil.kr)` 로 바꾼다. 줄의 나머지 글자는 한 글자도 바꾸지 않는다. 결과 키: `분쟁 해결: 전자상거래 등에서의 소비자보호에 관한 법률에 따라 본 거래에 관한 불만이나 분쟁은 고객센터(codingbuilder@cobil.kr) 또는 전자거래분쟁조정위원회를 통해 접수 및 처리될 수 있습니다.`
- **`src/components/landing-v2/sections/FinalCtaFooter.tsx:91~93`** 아래 3줄을 지운다(:94 `<p className="leading-relaxed">` 운영시간 블록은 그대로):
  ```
              <p className="mb-1">
                {t('landing2.footer.phone_label')}: {BUSINESS_INFO.customerCenter.phone}
              </p>
  ```
- **`src/components/PolicyModal.tsx:151`** 템플릿 문자열 안의 줄 `- 연락처: ${LEGAL_CONFIG.privacyOfficer.phone}` 한 줄을 통째로 지운다(:150 `- 이메일: …privacyOfficer.email` 줄·:152 `- 권익침해 구제방법…` 줄은 그대로. 이메일 값은 §2 legal.ts 를 따라간다).
- **`src/components/QuotationTemplate.tsx:31`** `          <p>{t('전화: 010-9275-9991')}</p>` → `          <p>{t('이메일: codingbuilder@cobil.kr')}</p>`
- **`src/components/FAQChatbot.tsx:70`** 문자열 안의 `(eorldjq2000@gmail.com)` 를 `(codingbuilder@cobil.kr)` 로 바꾼다. 줄의 나머지 글자(이모지 포함)는 그대로.

### §4 JSON-LD (2개 파일)

**`src/components/seo/JsonLd.tsx`**

- `:16` 지운다: `  let contact = '+82-2-1234-5678';`
- `:17` `  let email = 'contact@cobil.kr';` → `  const email = 'codingbuilder@cobil.kr';`
- `:25` 지운다: `      if (data?.contact) contact = data.contact;`
- `:26` 지운다: `      if (data?.email) email = data.email;`
- `:32` `  const jsonLd = generateJsonLdData({ lang, price, contact, email });` → `  const jsonLd = generateJsonLdData({ lang, price, email });`
- `:24` `if (data?.priceCore) price = data.priceCore;` 와 DB 읽기 블록은 그대로 둔다(가격은 DB 에서 읽는다).

**`src/lib/seo/jsonld.ts`**

- `:6` 지운다: `  contact: string;`
- `:10` `export function generateJsonLdData({ lang, price, contact, email }: JsonLdDataArgs) {` → `export function generateJsonLdData({ lang, price, email }: JsonLdDataArgs) {`
- `:34` 지운다: `        telephone: contact,`

### §5 번역 파일 6개 — 줄 원문으로 찾아 고친다

번역 키는 한국어 원문이라 코드의 `t('…')` 문구를 바꾼 만큼 키도 바꾼다. 줄 형식은 `  "키": "값",`(앞 공백 2칸, 끝 쉼표)이다. 줄 번호는 base 기준 안내이고, 실제로는 `grep -n` 으로 줄 원문을 찾아 고친다. 한 파일에서 지우는 줄이 있으므로 아래에서 위로 고친다. 키 순서는 바꾸지 않는다(이름만 제자리에서 바꾼다).

**작업 A — 키 이름 바꾸기 (§3 RefundContent:90 에 대응)**: 키 `고객센터: 010-9275-9991 (평일 10시~17시)` → 키 `고객센터 운영시간: 평일 10시~17시`, 값은 파일마다:

| 파일 | 현재 줄 번호 | 새 값 |
|---|---|---|
| src/locales/ko.json | :1674 | `고객센터 운영시간: 평일 10시~17시` |
| src/locales/en.json | :1685 | `Customer Center Hours: Weekdays 10:00 - 17:00` |
| src/locales/ja.json | :1683 | `カスタマーセンター営業時間：平日10時～17時` |
| src/locales/zh.json | :1682 | `客户中心营业时间：平日 10:00 - 17:00` |
| public/locales/en.json | :1405 | `Customer Center Hours: Weekdays 10:00 - 17:00` |
| ko_extracted.json | :1056 | `고객센터 운영시간: 평일 10시~17시` |

(en·ja·zh 값의 시간 표기 `Weekdays 10:00 - 17:00`·`平日10時～17時`·`平日 10:00 - 17:00` 는 src/lib/legal/sellerText.ts:16~19 의 교체 목록과 글자까지 같아야 하니 위 표 그대로 쓴다.)

**작업 B — 이메일 키 이름·값 바꾸기 (§3 RefundContent:91·QuotationTemplate:31 에 대응)**: 키 `이메일: eorldjq2000@gmail.com` → 키 `이메일: codingbuilder@cobil.kr`:

| 파일 | 현재 줄 번호 | 새 값 |
|---|---|---|
| src/locales/ko.json | :3797 | `이메일: codingbuilder@cobil.kr` |
| src/locales/en.json | :3826 | `Email: codingbuilder@cobil.kr` |
| src/locales/ja.json | :3812 | `Eメール: codingbuilder@cobil.kr` |
| src/locales/zh.json | :3810 | `电子邮件：codingbuilder@cobil.kr` |
| public/locales/en.json | :2885 | `Email: codingbuilder@cobil.kr` |
| ko_extracted.json | :1057 | `이메일: codingbuilder@cobil.kr` |

(zh 의 쌍점은 전각 `：`, ja 는 반각 `:` 그대로다 — 현재 줄의 구두점을 바꾸지 않고 `eorldjq2000@gmail.com` 부분만 `codingbuilder@cobil.kr` 로 바꾼 결과다.)

**작업 C — 줄 지우기 (키 `전화: 010-9275-9991`, QuotationTemplate 가 더는 쓰지 않는다)**: src/locales/ko.json:4190, en.json:4218, ja.json:4199, zh.json:4197, public/locales/en.json:1934, ko_extracted.json:1588 각각 `  "전화: 010-9275-9991": …,` 한 줄.

**작업 D — 분쟁 해결 키 (§3 PaymentConfirmationDoc:117 에 대응, src/locales 4개만)**: 키와 값 양쪽의 `010-9275-9991` 을 `codingbuilder@cobil.kr` 로 바꾼다(다른 글자는 그대로): ko.json:6823, en.json:6835, ja.json:6809, zh.json:6807. 값에서 괄호 안이 `（codingbuilder@cobil.kr）`(ja·zh 전각)·`(codingbuilder@cobil.kr)`(ko·en)가 된다.

**작업 E — 줄 지우기 (키 `landing2.footer.phone_label`, FinalCtaFooter 가 더는 쓰지 않는다)**: src/locales/ko.json:9166, en.json:8776, ja.json:8757, zh.json:9175 각각 한 줄.

**그대로 두는 것**: 키 `예: 02-1234-5678`(입력 예시, 5개 파일 모두), 키 `전화:`(ko 8922·en 9097·ja 9123·zh 8949, 일반 문구), `landing2.footer.hours_label`·`운영시간:` 키.

끝난 뒤 6개 파일을 각각 `node -e "JSON.parse(require('fs').readFileSync('<파일>','utf8'))"` 로 열어 JSON 이 깨지지 않았는지 확인하고(BOM 없이 저장, 줄바꿈 방식은 원래 파일 그대로), `grep -c -E "010-9275-9991|010-5635-7776|eorldjq2000@gmail.com" <파일>` 이 6개 모두 0 인지 확인한다.

### §6 기존 시험 기대값 갱신 (사장님 결정으로 명세가 바뀐 것 — 아래 줄만)

- **`src/config/__tests__/brand.test.ts`**: `:27` `    expect(brand.csPhone).toBe('010-9275-9991');` → `    expect('csPhone' in brand).toBe(false);` / `:28` `eorldjq2000@gmail.com` → `codingbuilder@cobil.kr` / `:45` `    process.env.NEXT_PUBLIC_BRAND_CS_PHONE = '02-1234-5678';` 줄 삭제 / `:58` `    expect(brand.csPhone).toBe('02-1234-5678');` 줄 삭제.
- **`src/config/billing.test.ts:19`** `eorldjq2000@gmail.com` → `codingbuilder@cobil.kr`.
- **`src/lib/seo/__tests__/seoBranding.test.ts`**: `:50` `      contact: '010-9275-9991',` 줄 삭제 / `:51` `      email: 'eorldjq2000@gmail.com',` → `      email: 'codingbuilder@cobil.kr',` / `:61` `    expect(org.contactPoint?.telephone).toBe('010-9275-9991');` → `    expect(Object.keys(org.contactPoint ?? {})).not.toContain('telephone');` / `:62` `eorldjq2000@gmail.com` → `codingbuilder@cobil.kr`.
- **`src/lib/legal/__tests__/sellerFixtures.ts`**: `:7` `  NEXT_PUBLIC_SELLER_PHONE: '02-0000-0000',` 와 `:14` `  NEXT_PUBLIC_SELLER_CPO_PHONE: '02-0000-0001',` 두 줄 삭제.
- **`src/lib/legal/__tests__/legalPages.test.ts`**: `:37` `    expect(pages.RefundContent).toContain(env.NEXT_PUBLIC_SELLER_PHONE);` 줄 삭제 / `:52` `    expect(pages.RefundContent).toContain('고객센터: 미설정 (미설정)');` → `    expect(pages.RefundContent).toContain('고객센터 운영시간: 미설정');`. `:42` 의 부정 단언 목록(`'코빌원', 'eorldjq2000@gmail.com', '010-9275-9991', '010-5635-7776'`)과 `:53` `이메일: 미설정` 단언은 그대로 둔다.
- **`src/lib/legal/__tests__/legalTranslations.test.ts`**: `:33` 정규식 안의 `^고객센터: 010-|^이메일: eorldjq` 를 `^고객센터 운영시간: 평일|^이메일: codingbuilder` 로 바꾼다(정규식의 다른 부분과 `:34` `toHaveLength(7)` 는 그대로 — 키 하나가 이름만 바뀌어 일곱 개가 유지된다) / `:42` 배열 `['COMPANY_NAME', 'SERVICE_NAME', 'SERVICE_SHORT_NAME', 'PHONE', 'EMAIL', 'OPERATING_HOURS']` 에서 `'PHONE', ` 만 뺀다. `:45`·`:46` 의 부정 단언 목록은 그대로 둔다.
- **`src/lib/legal/__tests__/sellerConfig.test.ts`**: `:40` `        phone: env.NEXT_PUBLIC_SELLER_PHONE,` 줄 삭제 / `:66` `    expect(POLICY_CONTENTS.privacy).toContain(\`- 연락처: ${env.NEXT_PUBLIC_SELLER_CPO_PHONE}\`);` → `    expect(POLICY_CONTENTS.privacy).not.toContain('- 연락처:');` / `:79` `      customerCenter: { phone: '미설정', email: '미설정', operatingHours: '미설정' },` → `      customerCenter: { email: '미설정', operatingHours: '미설정' },` / `:84` `    expect(POLICY_CONTENTS.privacy).toContain('- 연락처: 미설정');` → `    expect(POLICY_CONTENTS.privacy).not.toContain('- 연락처:');`. `:56` 부정 단언(`eorldjq2000@gmail.com`)과 `:67`·`:68` 은 그대로 둔다.

### §7 기본 문서 스냅샷 `src/lib/legal/__tests__/fixtures/defaultDocuments.json` 재생성

생성 스크립트가 없다. §2~§6 을 모두 끝낸 뒤에 한다(소스가 안 끝났으면 스냅샷도 틀린다).

1. 현재 파일의 최상위 키는 이 순서다: `businessInfo`, `policies`, `dpa`, `html`. `policies` 의 키는 `terms`, `privacy`, `marketing`, `dpa`, `html` 의 키는 `TermsContent`, `RefundContent`, `PrivacyContent`, `businessInfo` 의 키는 `companyName`, `ceoName`, `businessNumber`, `address`, `mailOrderReportNumber`, `customerCenter` 이다. 파일은 `JSON.stringify(객체) + '\n'` 한 줄이다(들여쓰기 없음).
2. 일회용 시험 파일 `src/lib/legal/__tests__/regen.tmp.test.ts` 를 아래 그대로 만든다(sellerConfig.test.ts:5~20·legalPages.test.ts:7~19 와 같은 방식: 같은 LanguageContext 목, 같은 환경변수 비우기 sellerEnvNames, 같은 모듈 import, 같은 renderToStaticMarkup):

```ts
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';
import { sellerEnvNames } from './sellerFixtures';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (key: string) => key }) }));

beforeEach(() => {
  vi.resetModules();
  for (const name of sellerEnvNames) vi.stubEnv(name, undefined);
});

it('regen defaultDocuments.json (일회용, 커밋 금지)', async () => {
  const { BUSINESS_INFO } = await import('../businessInfo');
  const { DPA_TEXT } = await import('../dpaText');
  const { POLICY_CONTENTS } = await import('@/components/PolicyModal');
  const { default: Terms } = await import('@/components/legal/TermsContent');
  const { default: Refund } = await import('@/components/legal/RefundContent');
  const { default: Privacy } = await import('@/components/legal/PrivacyContent');
  const out = {
    businessInfo: BUSINESS_INFO,
    policies: POLICY_CONTENTS,
    dpa: DPA_TEXT,
    html: {
      TermsContent: renderToStaticMarkup(createElement(Terms)),
      RefundContent: renderToStaticMarkup(createElement(Refund)),
      PrivacyContent: renderToStaticMarkup(createElement(Privacy)),
    },
  };
  writeFileSync(
    fileURLToPath(new URL('./fixtures/defaultDocuments.json', import.meta.url)),
    JSON.stringify(out) + '\n',
  );
  expect(Object.keys(out)).toEqual(['businessInfo', 'policies', 'dpa', 'html']);
});
```

3. `npx vitest run src/lib/legal/__tests__/regen.tmp.test.ts` 를 한 번만 돌린다(포그라운드).
4. 전후 차이 확인용 일회용 스크립트 `.tmp-fixture-diff.mjs`(저장소 루트)를 아래 그대로 만들고 `node .tmp-fixture-diff.mjs` 를 돌려 출력 전체를 REPORT.md 의 "스냅샷 전후 차이" 절에 붙인다(HEAD 는 아직 커밋 전이라 base c7706f73 이다):

```js
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const P = 'src/lib/legal/__tests__/fixtures/defaultDocuments.json';
const oldJ = JSON.parse(execSync(`git show HEAD:${P}`, { maxBuffer: 1 << 28 }).toString('utf8'));
const newJ = JSON.parse(readFileSync(P, 'utf8'));
const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) =>
  typeof v === 'object' && v !== null ? flat(v, `${p}${k}.`) : [[`${p}${k}`, String(v)]]);
const oldMap = new Map(flat(oldJ));
const newMap = new Map(flat(newJ));
const parts = (s) => new Set(s.split(/\n|></));
for (const [key, oldVal] of oldMap) {
  const newVal = newMap.get(key);
  if (newVal === undefined) { console.log(`[삭제된 키] ${key}`); continue; }
  if (newVal === oldVal) continue;
  const a = parts(oldVal);
  const b = parts(newVal);
  for (const x of a) if (!b.has(x)) console.log(`${key}\n  - ${x}`);
  for (const x of b) if (!a.has(x)) console.log(`${key}\n  + ${x}`);
}
for (const key of newMap.keys()) if (!oldMap.has(key)) console.log(`[새 키] ${key}`);
```

5. 재생성 결과를 검사한다 — 모두 맞아야 한다:
   - `node -e "const s=require('fs').readFileSync('src/lib/legal/__tests__/fixtures/defaultDocuments.json','utf8');const c=(m)=>s.split(m).length-1;console.log(c('010-9275-9991'),c('010-5635-7776'),c('eorldjq2000@gmail.com'),c('codingbuilder@cobil.kr'),c('고객센터 운영시간: 평일 10시~17시'),JSON.stringify(JSON.parse(s))+'\n'===s)"` 의 출력이 `0 0 0 10 1 true` 이다(옛 값 0건, 새 이메일은 옛 이메일 자리 10곳 그대로 10건, 환불 페이지의 운영시간 줄 1건, 한 줄 JSON 형식 유지).
   - `.tmp-fixture-diff.mjs` 출력에서 사라진 문자열은 `eorldjq2000@gmail.com`·`010-9275-9991`·`010-5635-7776`·`고객센터: 010-9275-9991 (평일 10시~17시)`·`- 연락처: 010-5635-7776` 이 들어 있는 조각뿐이고, 새로 생긴 문자열은 `codingbuilder@cobil.kr`·`고객센터 운영시간: 평일 10시~17시` 가 들어 있는 조각뿐이다. 그 밖의 조각이 차이에 나오면 코드를 고치지 말고 그 조각을 REPORT.md 에 적고 멈춘다.
6. `src/lib/legal/__tests__/regen.tmp.test.ts` 와 `.tmp-fixture-diff.mjs` 를 지운다(`git status` 에 둘 다 없어야 한다). 둘 다 커밋하지 않는다.

### §8 검증·커밋·보고서

- verify 를 포그라운드로 돌려 전부 exit 0 인지 본다. §1 의 새 시험 전체와 §6 에서 고친 시험 6개 파일, `src/components/seo/__tests__/JsonLd.ui.test.tsx`·paymentStatement·pgr55 UI 시험이 그대로 통과해야 한다.
- 커밋 1개: 지운 일회용 파일 두 개를 뺀 owns 의 소스·시험·번역·스냅샷 파일 28개(REPORT.md 제외)를 `git add` 한 뒤 아래 줄로 커밋한다.

git commit -m "PGR139-CONTACT: 공개 전화 삭제, 공개 이메일 codingbuilder@cobil.kr 로 통일"

- `REPORT.md`(커밋하지 않는다): ① §1 에서 고치기 전에 실패한 시험 이름 전체 ② §7 "스냅샷 전후 차이" 절(.tmp-fixture-diff.mjs 출력 전체) ③ verify 출력 마지막 30줄 ④ 바꾼 줄 수(`git show --stat HEAD` 한 줄 요약).

## 허용

- §1 새 시험 파일 만들기, §2~§6 에 적은 줄만 바꾸기, §7 일회용 파일 2개 만들기·실행·삭제와 defaultDocuments.json 덮어쓰기, §8 커밋 1개와 REPORT.md 작성.
- 시험 기대값 변경은 §6 에 적은 줄 한정이다. 이것은 사장님 결정(11-19)으로 명세가 바뀐 것이라 허용한다.

## 금지

- src/app/api/auth/recover-account/route.ts:84 (`userEmail === "eorldjq2000@gmail.com"`, 마스터 관리자 권한 확인용이라 공개 연락처가 아니다)는 건드리지 마라.
- docs/legal/DPA_v1_source.md:17·:263, apps/admin 아래 전부(apps/admin/src/components/FAQChatbot.tsx:68 의 옛 이메일 포함, COBIL-admin 폐기 예정), .agents/rules/common-harness.md:41, scripts/git_push.js·scripts/git_push_quick.js·fix_bat.js 의 깃 계정 이메일, .github/dependabot.yml, 저장소 루트의 옛 PGR24-WL1 보고서 파일은 건드리지 마라.
- 입력 예시 키 `예: 02-1234-5678`(번역 5개 파일)과 ClientAddForm 의 placeholder, `02-1234-5678` 같은 일반 전화 파싱 샘플 시험(src/lib/security/maskSensitiveText.test.ts:60 등)은 바꾸지 마라.
- src/lib/legal/dpaText.ts·src/lib/legal/businessInfo.ts·src/lib/legal/policyVersions.ts 는 고치지 마라(dpaText 는 legal.ts 값을 따라가고, 버전 날짜는 open 의 사장님 결정 사항이다).
- src/components/seo/JsonLd.tsx 의 DB 가격 읽기(`data?.priceCore`)를 지우지 마라. 가격 동작은 그대로여야 한다.
- 번역 키 `전화:`·`landing2.footer.hours_label`·`운영시간:`·`고객센터:` 는 지우지 마라. §5 에 적은 줄 밖의 번역 줄은 건드리지 마라.
- 기존 시험 단언 삭제·완화·skip 금지. §6 에 적은 줄만 바꾸고, 부정 단언(없어야 한다는 단언 — legalPages.test.ts:42·legalTranslations.test.ts:45·sellerConfig.test.ts:56)은 그대로 두며, 시험 시간 제한 변경 금지. 새 시험 `businessInfo.contact.test.ts` 의 단언을 지우거나 FILES 에서 파일을 빼지 마라.
- 기능 삭제로 시험을 통과시키지 마라: 이메일 줄·운영시간 줄·가격 읽기·`BUSINESS_INFO` 렌더 줄은 지우지 않는다. 지우는 것은 §2~§4 에 적은 전화 줄뿐이다.
- 운영 환경변수(NEXT_PUBLIC_SELLER_*·NEXT_PUBLIC_BRAND_*)를 .env 파일에 쓰거나 읽지 마라. 시크릿 값은 읽지도 적지도 않는다.
- defaultDocuments.json 을 손으로 고치지 마라(§7 의 일회용 시험으로만 만든다). 일회용 파일 2개는 커밋하지 마라.
- `--no-verify` 금지, 백그라운드 실행 금지.
