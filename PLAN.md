---
intent: "PGR76-TOKUI: AI 토큰 구매 화면이 가격을 브라우저에서 계산(calculateAiTokenPrice)해 옛 경로 /api/portone/prepare-token-purchase 로 보낸다. 서버 결제 정보(/api/v2/billing/rights)를 받은 회사는 PGR70 의 서버 견적(GET /api/v2/billing/tokens/quote)·서버 결제 준비(POST /api/v2/billing/tokens/prepare)·결제 확인(POST /api/v2/billing/payments/verify)으로 사게 하고, 화면에 서버 견적(공급가·부가세·합계·할인율·더 싼 수량)과 현재 잔액을 보여 준다. 서버 결제 정보가 없는 회사는 지금 방식 그대로"
risk: medium
base: "a9af8740"
owns:
  - src/app/[lang]/settings/billing/components/v2TokenPurchase.ts
  - src/app/[lang]/settings/billing/components/v2TokenPurchase.test.ts
  - src/app/[lang]/settings/billing/components/TokenQuoteSummary.tsx
  - src/app/[lang]/settings/billing/components/__tests__/tokenQuoteSummary.ui.test.tsx
  - src/app/[lang]/settings/billing/components/tabs/AiTokenPurchaseTab.tsx
  - src/app/[lang]/settings/billing/components/useBillingPaymentActions.ts
  - src/app/[lang]/settings/billing/components/useBillingPaymentActions.test.ts
  - src/app/[lang]/settings/billing/components/BillingPageContent.tsx
  - src/locales/ko.json
  - REPORT_PGR76-TOKUI.md
owns_source: "클로드 조사(레인 rebuild/pgr35-all HEAD a9af8740). 충전 함수 handleChargeTokens 는 src/app/[lang]/settings/billing/components/useBillingPaymentActions.ts:168-192, 호출부는 BillingPageContent.tsx:188 하나. 탭 AiTokenPurchaseTab 사용처는 BillingPageContent.tsx:182-192 하나. serverRights 는 useBillingPricing.ts:23, :45 가 /api/v2/billing/rights 응답을 넣고 실패하면 null 로 남는다. rights 응답에 aiTokenBalance 가 있다(src/server/billing/rights.ts:31, :41). 서버 견적 응답 형태는 src/server/billing/tokens/tokenQuote.ts:19-28 TokenQuote, 준비 응답은 src/server/billing/tokens/prepareTokenPurchase.ts:11-20. 결제 확인은 src/server/billing/payments/effects.ts:38 에서 kind TOKEN 을 applyTokenPaid 로 처리한다. 쓰기 경로는 src/server/http/defineRoute.ts:41 이 Idempotency-Key 헤더를 요구한다. 흐름은 같은 폴더 v2ModulePurchase.ts:33-129 를 본뜬다."
tests_checked: "지킬 기존 시험(단언 수정 금지): src/app/[lang]/settings/billing/components/useBillingPaymentActions.test.ts 시험 5·6·7(serverRights 없이 옛 경로 /api/portone/prepare-token-purchase 단언), src/app/[lang]/settings/billing/__tests__/w4_subscription.ui.test.tsx, pgr55_billing_honest.ui.test.tsx, w4_refund.ui.test.tsx. 서버 쪽 tests/pg/pgr70_token_quote·pgr70_token_paid 는 PGR70 에서 통과(이번에 서버는 바꾸지 않는다)."
verify: npm run check-i18n && npx tsc --noEmit -p . && npm run typecheck:strict && npx vitest run "src/app/[lang]/settings/billing/components/v2TokenPurchase.test.ts" "src/app/[lang]/settings/billing/components/__tests__/tokenQuoteSummary.ui.test.tsx" "src/app/[lang]/settings/billing/components/useBillingPaymentActions.test.ts" "src/app/[lang]/settings/billing/components/useBillingPaymentActions.v2.test.ts" "src/app/[lang]/billing/__tests__/w4_checkout.ui.test.tsx" "src/app/[lang]/settings/billing/__tests__/w4_subscription.ui.test.tsx" "src/app/[lang]/settings/billing/__tests__/pgr55_billing_honest.ui.test.tsx" "src/app/[lang]/settings/billing/__tests__/w4_refund.ui.test.tsx" "src/app/[lang]/settings/billing/components/__tests__/moduleLinksBox.ui.test.tsx" "src/app/[lang]/settings/billing/components/__tests__/modulePurchaseResult.ui.test.tsx" && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR76-TOKUI AI 토큰 구매 화면을 서버 견적·서버 결제 준비로 전환

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- 지금 `useBillingPaymentActions.ts:168-192` 는 `calculateAiTokenPrice` 로 브라우저에서 금액을 계산해 `/api/portone/prepare-token-purchase` 에 보낸다.
- 서버 경로(PGR70)는 이미 있다:
  - `GET /api/v2/billing/tokens/quote?quantity=<숫자>` → `{ quantity, unitPriceMilli, discountRate, supplyKrw, vatKrw, totalKrw, currency, cheaperQuantity }`. 금액은 문자열. 100개 단위가 아니거나 100 미만이면 400 `TOKEN_QUANTITY_INVALID`.
  - `POST /api/v2/billing/tokens/prepare` 본문 `{ quantity }`, `Idempotency-Key` 헤더 필수 → `{ paymentId, storeId, amountKrw, currency, expiresAt, orderName, quantity, cheaperQuantity }`.
  - `POST /api/v2/billing/payments/verify` 본문 `{ paymentId }` → `{ status }`.
- `serverRights`(BillingPageContent.tsx:38)는 v2 rights 응답이고 없으면 null. 응답에 `aiTokenBalance`(숫자)가 있다.
- 줄 수 상한: `scripts/harness/baseline.json` maxFilesOver200 = 0 — **모든 파일 200줄 이하**. BillingPageContent.tsx 는 지금 199줄, useBillingPaymentActions.ts 는 195줄이라 아래 지정한 줄 수만큼만 늘릴 수 있다.

## §0 할 일 1번: 실패하는 시험부터
§1 전에 아래 두 시험 파일을 쓰고 돌려 실패(모듈 없음)를 보고서에 적는다.

### `src/app/[lang]/settings/billing/components/v2TokenPurchase.test.ts` (150줄 이하)
`vi.mock('@/lib/v2/client', ...)` 로 `v2Fetch` 를 vi.fn 으로, `V2Error` 는 실제 클래스(`await importOriginal()`)를 쓴다. `sonner` 는 `toast: { error, success, info }` vi.fn. `window.confirm` 은 `vi.spyOn(window, 'confirm')`. `requestCardPayment` 는 vi.fn. 공통 준비 응답 `PREP = { paymentId: 'cbl_x', amountKrw: '4500', orderName: 'AI 토큰 300개' }`.

| 이름 | 준비 | 호출 | 기대 |
|---|---|---|---|
| T1 | v2Fetch 1회째 PREP, 2회째 `{ status: 'PAID' }`; confirm true; requestCardPayment → `{}` | `runV2TokenPurchase({ quantity: 300, idempotencyKey: 'k1', attemptKeyRef: { current: 'k1' }, requestCardPayment, t: (k) => k })` | v2Fetch 1번째 인자 `'/api/v2/billing/tokens/prepare'`, 2번째 `{ method: 'POST', headers: { 'Idempotency-Key': 'k1' }, body: JSON.stringify({ quantity: 300 }) }`; requestCardPayment `('cbl_x', 'AI 토큰 300개', 4500)`; v2Fetch 2회째 `('/api/v2/billing/payments/verify', { method: 'POST', body: JSON.stringify({ paymentId: 'cbl_x' }) })`; `toast.success` 1회; `attemptKeyRef.current === null` |
| T2 | v2Fetch 가 `new V2Error(400, 'TOKEN_QUANTITY_INVALID', '수량은 100개 단위로 100개 이상 입력해 주세요')` 로 reject | T1 과 같음 | `toast.error('수량은 100개 단위로 100개 이상 입력해 주세요')`; requestCardPayment 0회; v2Fetch 1회 |
| T3 | PREP; confirm **false** | T1 과 같음 | requestCardPayment 0회; v2Fetch 1회 |
| T4 | PREP; confirm true; requestCardPayment → `{ code: 'FAIL', message: '한도 초과' }` | T1 과 같음 | `toast.error('결제 실패: 한도 초과')`; v2Fetch 1회(verify 안 부름) |
| T5 | v2Fetch → `{ ...PREP, amountKrw: '0' }` | T1 과 같음 | `toast.error('결제 정보를 준비하지 못했습니다.')`; confirm 0회; requestCardPayment 0회 |
| T6 | v2Fetch 가 `new V2Error(409, 'IDEMPOTENCY_CONFLICT', '충돌')` 로 reject | attemptKeyRef `{ current: 'k1' }` | `attemptKeyRef.current === null`; `toast.error('충돌')` |
| T7 | PREP 후 `{ status: 'PENDING' }`; confirm true; requestCardPayment → `{}` | T1 과 같음 | `toast.info` 1회, `toast.success` 0회, `attemptKeyRef.current === 'k1'` |
| T8 | PREP; confirm true; requestCardPayment → `null`(결제창 취소) | T1 과 같음 | v2Fetch 1회, toast.error·success·info 모두 0회 |
| Q1 | v2Fetch → `{ totalKrw: '450' }` | `fetchTokenQuote(500)` | v2Fetch 가 정확히 인자 1개 `'/api/v2/billing/tokens/quote?quantity=500'` 로 호출됨 |
| C1 | v2Fetch 를 T2 처럼 reject, `setIsChargingTokens` vi.fn, keyRef `{ current: null }` | `chargeTokensV2({ quantity: 300, keyRef, setIsChargingTokens, requestCardPayment, t: (k) => k })` | `setIsChargingTokens` 호출 인자 순서 `true` 다음 `false`; prepare 호출의 `headers['Idempotency-Key']` 가 길이 1 이상 문자열 |

### `src/app/[lang]/settings/billing/components/__tests__/tokenQuoteSummary.ui.test.tsx` (130줄 이하)
`vi.mock('@/lib/v2/client', ...)` 로 v2Fetch vi.fn(V2Error 는 실제). `@testing-library/react` 의 `render, screen, fireEvent, waitFor, cleanup`. `t = (k: string) => k`, `formatCurrency = (v: number) => v + '원'`.

| 이름 | 준비·호출 | 기대 |
|---|---|---|
| U1 | v2Fetch → `{ quantity: 300, unitPriceMilli: 1500, discountRate: 0, supplyKrw: '409', vatKrw: '41', totalKrw: '450', currency: 'KRW', cheaperQuantity: null }`; `render(<TokenQuoteSummary quantity={300} balance={1200} onQuantityChange={vi.fn()} onCharge={vi.fn()} isCharging={false} formatCurrency={formatCurrency} t={t} />)` | waitFor 후 `450원`, `409원`, `41원` 이 보이고 `현재 잔액 1,200개` 가 보인다; 이름 `즉시 충전하기` 버튼 enabled |
| U2 | U1 응답에서 `quantity: 4900, cheaperQuantity: 5000`; quantity prop 4900; onQuantityChange vi.fn | 이름 `5,000개로 바꾸기` 버튼 클릭 → `onQuantityChange(5000)` 1회 |
| U3 | v2Fetch 가 `new V2Error(400, 'TOKEN_QUANTITY_INVALID', '수량은 100개 단위로 100개 이상 입력해 주세요')` reject; quantity 150 | waitFor 후 그 메시지가 `role="alert"` 로 보이고 충전 버튼 disabled; 클릭해도 onCharge 0회 |
| U4 | U1 응답, onCharge vi.fn | waitFor 후 버튼 클릭 → onCharge 1회 |
| U5 | U1 응답, `isCharging={true}` | 이름 `결제 진행 중...` 버튼 disabled |

## §1 구현 (이 범위만)
1. 새 파일 `src/app/[lang]/settings/billing/components/v2TokenPurchase.ts`(120줄 이하). `v2ModulePurchase.ts:66-129` 흐름을 본뜬다. import: `toast` from 'sonner', `v2Fetch, V2Error` from '@/lib/v2/client'.
   - `export type TokenQuoteView = { quantity: number; unitPriceMilli: number; discountRate: number; supplyKrw: string; vatKrw: string; totalKrw: string; currency: 'KRW'; cheaperQuantity: number | null }`
   - `export function fetchTokenQuote(quantity: number): Promise<TokenQuoteView>` → `v2Fetch<TokenQuoteView>('/api/v2/billing/tokens/quote?quantity=' + quantity)` (두 번째 인자 없음, Q1).
   - `export type CardPay = (paymentId: string, orderName: string, totalAmount: number) => Promise<{ code?: string; message?: string } | null | undefined>`
   - `export async function runV2TokenPurchase(a: { quantity: number; idempotencyKey: string; attemptKeyRef: { current: string | null }; requestCardPayment: CardPay; t: (k: string) => string }): Promise<void>` — 순서:
     ① prepare(T1 인자 그대로). catch: `e instanceof V2Error && e.status === 409` 이면 `a.attemptKeyRef.current = null`; `toast.error(e instanceof V2Error && e.message ? e.message : a.t('결제 중 오류가 발생했습니다.'))`; return.
     ② `const amount = Number(prep.amountKrw)`; `!Number.isSafeInteger(amount) || amount <= 0 || !prep.paymentId` → `toast.error(a.t('결제 정보를 준비하지 못했습니다.'))` return.
     ③ `window.confirm(a.t('이번 결제 금액: {amount}원 (부가세 포함). 진행할까요?').replace('{amount}', new Intl.NumberFormat('ko-KR').format(amount)))` 가 false 면 return.
     ④ `const res = await a.requestCardPayment(prep.paymentId, prep.orderName, amount)`; `res == null` 이면 return; `res.code != null` 이면 `toast.error('결제 실패: ' + res.message)` return.
     ⑤ verify(T1 인자). catch → `toast.error(a.t('결제 확인에 실패했습니다. 잠시 후 새로고침해 주세요.'))` return.
     ⑥ `PAID` → `a.attemptKeyRef.current = null`; `toast.success(a.t('{n}개 토큰이 충전되었어요.').replace('{n}', new Intl.NumberFormat('ko-KR').format(a.quantity)))`; `setTimeout(() => window.location.reload(), 1500)`. `PENDING` → `toast.info(a.t('결제를 확인하고 있어요. 잠시 후 새로고침해 주세요.'))`. 그 밖 → `toast.error(a.t('결제가 승인되지 않았습니다.'))`.
   - `export async function chargeTokensV2(a: { quantity: number; keyRef: { current: string | null }; setIsChargingTokens: (v: boolean) => void; requestCardPayment: CardPay; t: (k: string) => string }): Promise<void>`: `if (!a.keyRef.current) a.keyRef.current = crypto.randomUUID()`; `a.setIsChargingTokens(true)`; `try { await runV2TokenPurchase({ quantity: a.quantity, idempotencyKey: a.keyRef.current, attemptKeyRef: a.keyRef, requestCardPayment: a.requestCardPayment, t: a.t }) } finally { a.setIsChargingTokens(false) }`.
2. 새 파일 `src/app/[lang]/settings/billing/components/TokenQuoteSummary.tsx`(150줄 이하, `'use client'`). props: `{ quantity: number; balance: number; onQuantityChange: (n: number) => void; onCharge: () => void; isCharging: boolean; formatCurrency: (v: number) => string; t: (k: string) => string }`.
   - 같은 파일 안 `useTokenQuote(quantity, t)`: `useEffect` 로 300ms 뒤 `fetchTokenQuote(quantity)` 호출, 결과를 `{ quote: TokenQuoteView | null; error: string | null }` 상태에 넣는다. quantity 가 바뀌면 이전 타이머를 `clearTimeout` 하고, cleanup 에서 `alive = false` 로 늦게 온 응답은 버린다. 실패 시 `error = e instanceof V2Error && e.message ? e.message : t('견적을 불러오지 못했습니다.')`, `quote = null`.
   - 화면(className 은 `AiTokenPurchaseTab.tsx:99-138` 요약 상자의 것을 재사용):
     - 맨 위 한 줄: `t('현재 잔액 {n}개').replace('{n}', new Intl.NumberFormat('ko-KR').format(balance))`
     - quote 가 있으면: `t('공급가액')` + `formatCurrency(Number(quote.supplyKrw))`, `t('부가세')` + `formatCurrency(Number(quote.vatKrw))`, `quote.discountRate > 0` 이면 `{quote.discountRate}% {t('적용')}` 배지, `t('최종 결제 금액')` + `formatCurrency(Number(quote.totalKrw))`.
     - `quote.cheaperQuantity` 가 있으면 안내 `t('{n}개를 사면 할인이 커져 오히려 더 싸요.')` 와 버튼 `t('{n}개로 바꾸기')`(둘 다 `{n}` 을 `new Intl.NumberFormat('ko-KR').format(quote.cheaperQuantity)` 로 치환, `type="button"`), 클릭 → `onQuantityChange(quote.cheaperQuantity)`.
     - quote 도 error 도 없으면 `t('견적을 불러오는 중이에요.')`; error 면 그 문구를 `role="alert"` 로.
     - 충전 버튼: `type="button"`, `disabled={isCharging || !quote}`, 글자 `isCharging ? t('결제 진행 중...') : t('즉시 충전하기')`, 클릭 → `onCharge()`.
   - 모든 `t(` 인자는 위 문자열 리터럴(변수 금지).
3. `src/app/[lang]/settings/billing/components/tabs/AiTokenPurchaseTab.tsx`
   - props 인터페이스와 구조분해에 `serverTokens?: { balance: number } | null` 추가, `TokenQuoteSummary` import.
   - `:98-138` 결제 요약 블록을 `{serverTokens ? (<TokenQuoteSummary quantity={aiTokenAmount} balance={serverTokens.balance} onQuantityChange={onAiTokenAmountChange} onCharge={onChargeTokens} isCharging={isChargingTokens} formatCurrency={formatCurrency} t={t} />) : (` 기존 블록 그대로 `)}` 로 감싼다. 기존 블록 내용 변경 금지.
4. `src/app/[lang]/settings/billing/components/BillingPageContent.tsx` — **딱 1줄 추가**(200줄 상한): `:188` `onChargeTokens=...` 다음 줄에 `serverTokens={serverRights ? { balance: Number(serverRights.aiTokenBalance ?? 0) } : null}`.
5. `src/app/[lang]/settings/billing/components/useBillingPaymentActions.ts` — **3줄만 추가**:
   - import 한 줄: `import { chargeTokensV2 } from './v2TokenPurchase'`
   - `:42` 다음 줄: `const tokenKeyRef = useRef<string | null>(null)`
   - `:169`(100개 미만 검사 줄) 다음 줄: `if (serverRights) { await chargeTokensV2({ quantity: aiTokenAmount, keyRef: tokenKeyRef, setIsChargingTokens, requestCardPayment, t }); return }`
   - 그 밖의 줄(옛 경로 `:170-192` 포함) 변경 금지.
6. `src/app/[lang]/settings/billing/components/useBillingPaymentActions.test.ts` — 새 시험 1건만 **추가**(기존 시험 수정 금지):
   - 파일 위에 `vi.mock('./v2TokenPurchase', () => ({ chargeTokensV2: vi.fn(async () => {}) }))` 와 `import { chargeTokensV2 } from './v2TokenPurchase'`.
   - `it('PGR76: serverRights 가 있으면 옛 경로 대신 chargeTokensV2 로 산다', ...)`: defaultOptions 에 `serverRights: { subscription: null, modules: {} }` 를 더해 `handleChargeTokens(300)` → `chargeTokensV2` 1회, 첫 인자의 `quantity === 300`; `mocks.apiFetch` 0회; `mocks.requestPayment` 0회.
7. `src/locales/ko.json` — 새로 쓴 `t('…')` 리터럴 중 사전에 없는 키를 `"키": "키"` 로 맨 끝에 추가(`node scripts/check_i18n.js` 의 `Missing key` 출력 그대로). 기존 항목 순서·값 변경 금지, BOM 금지, JSON 유효. 줄끝은 손대지 말고 기존 파일 방식을 따른다.

## 금지 (쉬운 길 이름으로)
- 서버 파일(`src/server/**`, `src/app/api/**`) 수정, 옛 경로 `/api/portone/prepare-token-purchase` 호출 코드 삭제(serverRights 없을 때 그대로 써야 한다).
- 브라우저에서 금액을 계산해 서버에 보내기(v2 준비 본문은 `{ quantity }` 만).
- `useBillingPaymentActions.test.ts` 시험 5·6·7 등 기존 단언 수정·삭제·skip, `scripts/harness/baseline.json`·`scripts/check_i18n.js` 수정.
- 200줄 넘기기, 줄을 이어 붙여 줄 수만 맞추기(한 줄 400자 넘기 금지), `t(변수)` 동적 호출 추가, `fetch(` 직접 호출(`v2Fetch` 만).

## 완료 조건
- `src/app/[lang]/settings/billing/components/useBillingPaymentActions.ts:170` 이후 옛 경로가 그대로 남아 시험 5·6·7 통과, 새 시험 PGR76 통과, T1~T8·Q1·C1·U1~U5 통과.
- verify 전체 exit 0. 실패하면 고친 척하지 말고 실패 시험과 오류를 보고서에 적고 멈춘다.
- 보고서 `REPORT_PGR76-TOKUI.md`: §0 선행 실패 증적, 바꾼 파일:줄, 파일별 줄 수(200 이하 확인), 추가한 ko.json 키 목록, verify 결과.
- 커밋: owns 파일만 `git add` 후 `feat(billing): PGR76-TOKUI AI 토큰 구매를 서버 견적·결제 준비로 전환` 으로 커밋. push 금지.
