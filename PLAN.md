---
intent: "PGR69-PAYSTMT: 결제 확인서 [인쇄]가 빈 화면을 찍는 결함을 고치고, 결제 설정 영수증 이력 탭에 '기간별 결제 내역서'(기간 선택 → 인쇄/PDF 저장)를 추가한다"
risk: low
owns:
  - src/app/globals.css
  - src/components/billing/PaymentConfirmationDoc.tsx
  - src/app/[lang]/settings/billing/history/components/BillingHistoryContent.tsx
  - src/components/billing/PaymentStatementPrint.tsx
  - src/components/billing/paymentStatement.logic.ts
  - src/components/billing/paymentStatement.logic.test.ts
  - src/components/billing/__tests__/paymentStatement.ui.test.tsx
  - src/app/[lang]/settings/billing/__tests__/w4_refund.ui.test.tsx
  - src/app/[lang]/settings/billing/__tests__/pgr55_billing_honest.ui.test.tsx
  - REPORT_PGR69-PAYSTMT.md
owns_source: "클로드 조사(레인 HEAD aea6c081). BillingHistoryContent 를 import 하는 곳: src/app/[lang]/settings/billing/components/tabs/BillingHistoryTab.tsx:4, src/app/[lang]/settings/billing/__tests__/w4_refund.ui.test.tsx:5. PaymentConfirmationDoc 을 import 하는 곳: BillingHistoryContent.tsx:10, src/app/[lang]/settings/billing/__tests__/pgr55_billing_honest.ui.test.tsx:6. 두 시험 파일은 회귀 확인용(수정 금지). globals.css 의 @media print 블록은 128줄에서 시작하고 129-139줄 규칙이 nav, aside, header, .no-print, button, [data-sidebar], [role=navigation], .fixed 를 display:none !important 로 숨긴다. ModalPortal(src/components/common/ModalPortal.tsx:9)은 document.body 바로 아래에 그린다. v2 목록 API 는 같음 비교 필터만 있고(src/server/resources/sql.ts:43-48) limit 은 1~200(src/app/api/v2/r/[resource]/route.ts:70) 이라 기간은 화면에서 거른다. 새 파일 5개, 기존 수정 3개."
tests_checked: "BillingHistoryContent 를 렌더하는 시험은 w4_refund.ui.test.tsx 하나, PaymentConfirmationDoc 을 렌더하는 시험은 pgr55_billing_honest.ui.test.tsx 하나 — 둘 다 verify 에 넣었고 수정 금지. .tsx 시험은 -c vitest.ui.config.mts 로만 수집된다(vitest.ui.config.mts:10-16 의 include 에 src/components/**/__tests__/*.ui.test.tsx, src/app/**/__tests__/*.ui.test.tsx). 순수 로직 시험 .test.ts 는 기본 설정(vitest.config.mts:10 src/**/*.test.ts)."
verify: npx tsc --noEmit -p . && npm run typecheck:strict && npx vitest run src/components/billing/paymentStatement.logic.test.ts && npx vitest run -c vitest.ui.config.mts src/components/billing/__tests__/paymentStatement.ui.test.tsx "src/app/[lang]/settings/billing/__tests__/w4_refund.ui.test.tsx" "src/app/[lang]/settings/billing/__tests__/pgr55_billing_honest.ui.test.tsx" && node scripts/harness/line-guard.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/test-collection-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR69-PAYSTMT 결제 확인서 인쇄 결함 + 기간별 결제 내역서

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- 인쇄 결함 재현 완료(클로드, Playwright emulateMedia print): 확인서 창의 바깥 div 가 `fixed inset-0`(`src/components/billing/PaymentConfirmationDoc.tsx:39`)이고 `src/app/globals.css` 129-139줄이 인쇄 때 `.fixed` 를 숨겨서, 인쇄하면 확인서가 빠지고 뒤의 목록만 찍힌다(화면 true → 인쇄 false).
- 고객 결제 목록: `BillingHistoryContent.tsx:26` `useV2List<PaymentRow>('payments', { limit: 100 })`. 목록 API 는 limit 1~200, offset 지원, created_at 내림차순(`src/server/resources/sql.ts:60`). 날짜 범위 필터 없음.
- 데이터 읽기 도구: `v2List(resource, { limit, offset }, { signal })`(`src/lib/v2/client.ts:119`, 반환 `{ rows, limit, offset }`), `useV2Query(load)`(`src/hooks/v2/useV2Query.ts:10`, 반환 `{ data, error, loading, refetch }`).
- KST 도구: `formatKstDate(x, 'iso')` → 'YYYY-MM-DD'(KST), `toKstDateString()` → 오늘 KST 'YYYY-MM-DD'(`src/lib/kst.ts:35,157`).
- 사업자 정보: `BUSINESS_INFO`(`src/lib/legal/businessInfo.ts`) 의 `companyName`, `ceoName`, `businessNumber`, `address`.
- `BillingHistoryContent.tsx:146` 영수증 창의 상호명이 `(주)코빌원 ERP` 로 하드코딩돼 있다(틀린 상호) → `BUSINESS_INFO.companyName` 으로 바꾼다.

## §0 할 일 1번: 실패하는 시험부터
아래 두 시험 파일을 먼저 쓰고 돌려서 실패하는 시험 이름을 보고서에 적는다.

### `src/components/billing/paymentStatement.logic.test.ts` (새, 기본 vitest 설정)
- L1 `fetchAllPayments`: fetchPage 가 offset 0→200행, 200→200행, 400→37행을 돌려주면 rows 437개, truncated false, fetchPage 호출 인자 [0, 200, 400] 정확히.
- L2 10쪽이 모두 200행이면 rows 2000개, truncated true, fetchPage 호출 10번(11번째 호출 없음).
- L3 첫 쪽이 0행이면 rows 0개, truncated false, 호출 1번.
- L4 KST 경계: paid_at `'2026-01-31T15:00:00Z'`(KST 2026-02-01 00:00) 는 기간 2026-01-01~2026-01-31 에서 빠지고 2026-02-01~2026-02-28 에 들어간다. `'2026-01-31T14:59:59Z'` 는 1월 기간에 들어간다.
- L5 상태: FAILED·PENDING 은 빠지고 PAID·PARTIALLY_REFUNDED·REFUNDED 는 들어간다.
- L6 paid_at 이 null 이면 created_at 날짜로 거른다.
- L7 결과는 (paid_at ?? created_at) 오름차순.
- L8 `summarizeStatement`: PAID amount_krw `'110000'`(문자열) + PARTIALLY_REFUNDED 55000 + REFUNDED 33000 → `{ count: 3, totalCount: 2, totalKrw: 165000, supplyKrw: 150000, vatKrw: 15000 }`.
- L9 `isValidPeriod`: ('2026-01-01','2026-12-31') true, ('2026-03-05','2026-03-05') true, ('2026-02-01','2026-01-31') false, ('2026-1-1','2026-12-31') false, ('','2026-12-31') false.

### `src/components/billing/__tests__/paymentStatement.ui.test.tsx` (새, vitest.ui.config.mts)
- `vi.mock('@/lib/v2/client', () => ({ v2List: vi.fn() }))`. t 는 `(k: string) => k`, formatCurrency 는 `(v: number) => new Intl.NumberFormat('ko-KR').format(v) + '원'`. 각 시험 뒤 `cleanup()`.
- 기본 기간을 고정하려고 `vi.useFakeTimers({ toFake: ['Date'] })` + `vi.setSystemTime(new Date('2026-11-12T03:00:00Z'))`(KST 2026-11-12) — 시작일 기본값 '2026-01-01', 종료일 '2026-11-12'. 각 시험 뒤 `vi.useRealTimers()`.
- U1 v2List 가 `{ rows: [PAID 110000 paid_at '2026-03-02T01:00:00Z', REFUNDED 33000 paid_at '2026-04-02T01:00:00Z', FAILED 50000 paid_at '2026-05-02T01:00:00Z'], limit: 200, offset: 0 }` 을 돌려줄 때: 표 본문 행 2개(`screen.getAllByTestId('statement-row').length === 2`), 합계 칸(`getByTestId('statement-total')`) 텍스트에 '110,000원' 포함.
- U2 시작일 입력(`getByLabelText('시작일')`)을 '2026-12-01' 로 바꾸면 '시작일이 종료일보다 늦습니다' 가 보이고 인쇄 버튼(`getByRole('button', { name: /인쇄/ })`)이 disabled.
- U3 인쇄 버튼 클릭 → `vi.spyOn(window, 'print').mockImplementation(() => {})` 가 1번 불린다.
- U4 `document.body.querySelector(':scope > .print-root')` 가 null 이 아니다(내역서 창이 body 바로 아래 + print-root).
- U5 `PaymentConfirmationDoc`(payment `{ amount_krw: 110000, paid_at: '2026-03-02T01:00:00Z' }`, onClose vi.fn(), t, formatCurrency) 렌더 → `document.body.querySelector(':scope > .print-root')` 가 null 이 아니다.
- U6 닫기 버튼(`getByRole('button', { name: '닫기' })`) 클릭 → onClose 1번.
- U7 v2List 가 빈 rows → '이 기간에 결제 내역이 없습니다' 보이고 인쇄 버튼 disabled.

## §1 `src/components/billing/paymentStatement.logic.ts` (새, 80줄 이하, React import 금지)
```ts
export type StatementPayment = { id?: string; provider_payment_id?: string; amount_krw?: number | string; amount?: number; paid_at?: string | null; status?: string; created_at?: string };
export const STATEMENT_STATUSES = ['PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'];
export const TOTAL_STATUSES = ['PAID', 'PARTIALLY_REFUNDED'];
export const PAGE_SIZE = 200;
export const MAX_PAGES = 10;
export async function fetchAllPayments<T>(fetchPage: (offset: number) => Promise<T[]>): Promise<{ rows: T[]; truncated: boolean }>
export function isValidPeriod(from: string, to: string): boolean
export function selectStatementRows<T extends StatementPayment>(rows: T[], from: string, to: string): T[]
export function summarizeStatement(rows: StatementPayment[]): { count: number; totalCount: number; totalKrw: number; supplyKrw: number; vatKrw: number }
```
- fetchAllPayments: offset 0 부터 PAGE_SIZE 씩, 받은 쪽 길이가 PAGE_SIZE 보다 작으면 멈춘다. MAX_PAGES 쪽을 모두 꽉 채워 받았으면 더 부르지 않고 truncated true.
- isValidPeriod: 둘 다 `/^\d{4}-\d{2}-\d{2}$/` 이고 from <= to(문자열 비교).
- selectStatementRows: status 가 STATEMENT_STATUSES 안, `formatKstDate(r.paid_at || r.created_at, 'iso')` 가 from 이상 to 이하. 정렬은 `new Date(r.paid_at || r.created_at).getTime()` 오름차순, 같으면 id 문자열 비교.
- summarizeStatement: 금액 = `Number(r.amount_krw ?? r.amount ?? 0)`. totalKrw = TOTAL_STATUSES 행 금액 합, supplyKrw = `Math.round(totalKrw / 1.1)`, vatKrw = totalKrw - supplyKrw, count = 전체 행 수, totalCount = TOTAL_STATUSES 행 수.

## §2 `src/components/billing/PaymentStatementPrint.tsx` (새, 'use client', 190줄 이하)
- props `{ onClose: () => void; t: (key: string) => string; formatCurrency: (val: number) => string }`.
- 상태: `from` 기본 `` `${toKstDateString().slice(0, 4)}-01-01` ``, `to` 기본 `toKstDateString()`.
- 데이터: `const load = useCallback((signal: AbortSignal) => fetchAllPayments((offset) => v2List<StatementPayment>('payments', { limit: PAGE_SIZE, offset }, { signal }).then((r) => r.rows)), []);` → `useV2Query(load)`. 기간이 바뀌어도 다시 부르지 않는다(받은 전체에서 화면이 거른다).
- 구조: `<ModalPortal><div className="fixed inset-0 z-50 print-root flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm overflow-y-auto"><div className="bg-white dark:bg-neutral-900 w-full max-w-3xl rounded-3xl p-6 sm:p-8 ... max-h-[90vh] overflow-y-auto">`.
- 맨 위 조작 줄(`className="no-print ..."`): `<input type="date" aria-label="시작일">`, `<input type="date" aria-label="종료일">`, [인쇄 / PDF 저장] 버튼(Printer 아이콘, `onClick={() => window.print()}`, `disabled` = 기간 오류 또는 행 0개 또는 loading), [닫기] 버튼(`aria-label="닫기"`, onClose).
- 기간 오류(`!isValidPeriod`)면 조작 줄 아래 빨간 문장 `t('시작일이 종료일보다 늦습니다')`.
- 본문(인쇄되는 부분): 제목 `t('결제 내역서')`, `기간 {from} ~ {to}`, `발행일 {toKstDateString()}`, 공급자 `BUSINESS_INFO.companyName`·`BUSINESS_INFO.businessNumber`. 표 머리 [결제일, 주문 번호, 상태, 금액]. 행마다 `<tr data-testid="statement-row">`: `formatKstDate(paid_at || created_at, 'iso')`, `provider_payment_id || id || '-'`, 상태 글자(PAID '결제 완료', PARTIALLY_REFUNDED '부분 환불', REFUNDED '환불'), `formatCurrency(금액)`.
- 요약(`data-testid="statement-total"`): 결제 건수 totalCount, 공급가액 supplyKrw, 부가세 vatKrw, 합계 totalKrw(모두 formatCurrency). 그 아래 작은 글씨 `t('환불된 결제는 목록에만 표시하고 합계에서 뺍니다. 부분 환불은 결제 승인 금액 기준입니다.')`.
- loading 이면 `t('결제 내역을 불러오는 중입니다...')`, error 면 `t('결제 내역을 불러오지 못했습니다')`, 행 0개면 `t('이 기간에 결제 내역이 없습니다')`, truncated 면 `t('결제가 2,000건을 넘어 최근 2,000건만 포함했습니다')`.

## §3 `src/components/billing/PaymentConfirmationDoc.tsx`
- `:39` 바깥 div className 에 `print-root` 한 단어만 더한다(`fixed inset-0 z-50 print-root flex ...`). 그 밖의 줄은 바꾸지 마라.

## §4 `src/app/globals.css`
- `@media print {` 블록 안, 129-139줄 규칙(`.fixed { display: none !important; }` 로 끝나는 첫 규칙) 바로 다음에 아래를 그대로 넣는다. 다른 줄은 바꾸지 마라(파일 안 깨진 한글 주석도 그대로 둔다).
```css
  /* 인쇄용 창(print-root)이 열려 있으면 그 창만 인쇄한다 — 위 .fixed 숨김보다 구체적이라 이긴다 */
  body:has(> .print-root) > *:not(.print-root) {
    display: none !important;
  }
  .fixed.print-root {
    display: block !important;
    position: static !important;
    background: white !important;
    backdrop-filter: none !important;
    padding: 0 !important;
    overflow: visible !important;
  }
  .print-root * {
    max-height: none !important;
    overflow: visible !important;
    box-shadow: none !important;
  }
```

## §5 `src/app/[lang]/settings/billing/history/components/BillingHistoryContent.tsx`
- import 추가: `Printer`(lucide-react 기존 import 줄에), `PaymentStatementPrint` from `@/components/billing/PaymentStatementPrint`, `BUSINESS_INFO` from `@/lib/legal/businessInfo`.
- 상태 추가: `const [showStatement, setShowStatement] = useState(false);`.
- `결제 승인 내역` h3 가 있는 50-55줄 div 안, h3 다음에 버튼: `<button type="button" onClick={() => setShowStatement(true)} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1"><Printer className="w-3.5 h-3.5" />{t('기간별 내역 PDF')}</button>`. 이 버튼은 loading·error·0건과 상관없이 늘 보인다.
- `:146` `(주)코빌원 ERP` → `{BUSINESS_INFO.companyName}`.
- 끝의 `{selectedDoc && (...)}` 다음에 `{showStatement && <PaymentStatementPrint onClose={() => setShowStatement(false)} t={t} formatCurrency={formatCurrency} />}`.
- 파일은 200줄 이하 유지.

## §6 끝내기
- verify 를 포그라운드로 한 번 돌려 exit 0 을 확인하고, `REPORT_PGR69-PAYSTMT.md` 에 바뀐 파일·줄 수, §0 실패 목록, verify 결과를 적은 뒤 owns 파일만 커밋한다(메시지 `feat(billing): PGR69 결제 확인서 인쇄 결함 수정 + 기간별 결제 내역서`).
- 인쇄 결과(실제 브라우저 인쇄 모드)는 클로드가 검수 때 Playwright 로 확인한다 — 이 계약에서 Playwright 시험을 만들지 마라.

## 금지
- 서버·API·DB 수정 금지(`src/server/**`, `src/app/api/**`, `db/**`). 새 npm 의존성(jspdf, html2canvas, @react-pdf 등) 추가 금지 — PDF 는 브라우저 인쇄의 'PDF로 저장' 으로 만든다.
- 기존 시험 `w4_refund.ui.test.tsx`, `pgr55_billing_honest.ui.test.tsx` 수정 금지. 단언 삭제·완화·skip 금지.
- globals.css 의 기존 `.fixed`·`button` 숨김 규칙 삭제·수정 금지(다른 화면 인쇄에 쓰인다).
- 기존 확인서·영수증·환불 버튼 기능 삭제 금지. `RefundRequestButton` 수정 금지.
- `toISOString()` 로 날짜 만들기 금지(kst 도구만). 시험 코드에서도 기간 값은 문자열로 직접 쓴다.
- owns 밖 커밋 금지, push 금지, 백그라운드 실행 금지, BOM 금지.
