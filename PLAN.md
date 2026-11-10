---
intent: "PGR30-FU5 — 조사 보고서(ag-inv-fu/REPORT_AG-INV-FU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx"
  - "src/hooks/useTaxFinance.tsx"
  - "src/hooks/tax-finance/useTaxInvoiceActions.ts"
  - "src/app/[lang]/finance/vat/components/VatContent.tsx"
  - "src/app/[lang]/finance/fixed-assets/components/useFixedAssets.ts"
  - "src/hooks/useInventoryValuation.ts"
  - "src/components/finance/AnalyticsChartContent.tsx"
  - "src/hooks/useFinanceDashboard.ts"
  - "tests/finance/f-u5-tax-vat-assets.test.ts"
  - "REPORT_PGR30-FU5.md"
owns_source: "클로드 확인(11-10) — 위 보고서의 묶음 절 owns 목록을 그대로 옮김(백틱 경로 추출). 통합 브랜치 da9e9ef3 기준."
verify: "npx tsc --noEmit && npx vitest run && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/line-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 가짜 fetch 가 요청 내용과 상관없이 성공을 주는 시험 금지 — 목은 경로·메서드·x-company-id 헤더가 맞을 때만 성공을 돌려준다. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일 — 아래 절이 계약 본문이다(보고서에서 그대로 옮김)
1. 아래 "실패하는 시험 후보"를 먼저 쓰고 실패를 확인(원문을 REPORT 에).
2. 아래 목적대로 owns 안의 화면·훅·서버를 고쳐 시험을 통과시킨다. owns 밖 파일을 고쳐야 통과하는 경우 그 파일은 고치지 말고 REPORT 에 파일:줄과 이유.
3. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): npx tsc --noEmit, npx vitest run, npx vitest run -c vitest.ui.config.mts, 서버 파일을 바꿨으면 npx vitest run -c vitest.pg.config.mts. 요약 줄 원문을 REPORT 최종 검증 절에.

### 묶음 5: `F-U5` [세금계산서, 부가세, 고정자산 & 분석 (Tax Invoices, VAT, Assets & Analytics)]
- **목표**: 전자세금계산서 발행/관리, 부가세 신고서 및 명세서 집계, 고정자산 감가상각 실행, 지능형 ABC/재고평가 및 메인 대시보드 KPI의 v2 전환.
- **owns**:
  - `src/hooks/useTaxFinance.tsx`
  - `src/hooks/tax-finance/useTaxInvoiceActions.ts`
  - `src/app/[lang]/finance/vat/components/VatContent.tsx`
  - `src/app/[lang]/finance/fixed-assets/components/useFixedAssets.ts`
  - `src/hooks/useInventoryValuation.ts`
  - `src/components/finance/AnalyticsChartContent.tsx`
  - `src/hooks/useFinanceDashboard.ts`
  - `tests/finance/f-u5-tax-vat-assets.test.ts` (신규 시험)
- **실패하는 시험 후보 및 단언**:
  1. `it('should register tax invoice via /api/v2/finance/tax-invoices')`:
     - 단언: `expect(fetchMock).toHaveBeenCalledWith('/api/v2/finance/tax-invoices', expect.objectContaining({ method: 'POST', body: expect.stringContaining('"action":"SAVE"') }))`
  2. `it('should run depreciation through /api/v2/engines/depreciation/run')`:
     - 단언: `expect(fetchMock).toHaveBeenCalledWith('/api/v2/engines/depreciation/run', expect.objectContaining({ method: 'POST' }))`
  3. `it('should fetch ABC analytics from /api/v2/analytics/abc')`:
     - 단언: `expect(fetchMock).toHaveBeenCalledWith('/api/v2/analytics/abc', expect.anything())`
- **서버 '없음' 블로커**:
  - 홈택스/국세청 자동 스크래핑 및 사업자 인증서 설정 엔드포인트 부재.


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/finance` | `src/hooks/useFinanceDashboard.ts` | Firestore 직접 (`useFinanceDashboard.ts:47,77,78`)<br>`finance_snapshots`, `Expenses`, `clientReceivables` | `src/app/api/v2/analytics/dashboard/route.ts`<br>`src/app/api/v2/finance/statements/route.ts` | 없음 (대시보드 조회) | 전환 필요 |
  | `[lang]/finance/analytics` | `src/hooks/useInventoryValuation.ts` | Firestore 직접 (`useInventoryValuation.ts:21,32,60`)<br>`Lists`, `items`, `inventory_valuations` | `src/app/api/v2/engines/valuation/route.ts`<br>`src/app/api/v2/engines/valuation/run/route.ts`<br>`src/app/api/v2/r/stock-balances` (readOnly) | 없음 (재고평가액 조회) | 전환 필요 |
  | `[lang]/finance/analytics` | `src/components/finance/AnalyticsChartContent.tsx` | 옛 v1 API (`AnalyticsChartContent.tsx:19`)<br>`/api/analytics/abc` | `src/app/api/v2/analytics/abc/route.ts` | 없음 (ABC 분석 차트 조회) | 전환 필요 |
  | `[lang]/finance/fixed-assets` | `src/app/[lang]/finance/fixed-assets/components/useFixedAssets.ts` | 옛 v1 API (`useFixedAssets.ts:30,56,88,122`)<br>`/api/finance/fixed-assets` | `src/app/api/v2/finance/assets/route.ts`<br>`src/app/api/v2/engines/depreciation/route.ts`<br>`src/app/api/v2/engines/depreciation/run/route.ts`<br>`src/app/api/v2/r/fixed-assets`<br>`src/app/api/v2/r/asset-events` (readOnly) | 자산 등록 (`/api/v2/r/fixed-assets` 또는 `/api/v2/finance/assets`)<br>자산 처분 (`/api/v2/finance/assets` action: DISPOSE)<br>월 상각 실행 (`/api/v2/engines/depreciation/run`) | 전환 필요 |
  | `[lang]/finance/tax-finance` | `src/hooks/useTaxFinance.tsx` | Firestore 직접 (`useTaxFinance.tsx:36,47`)<br>`Clients`, `TaxInvoices`, `CardTransactions`<br>옛 v1 API (`useTaxFinance.tsx:85,127`)<br>`/api/finance/tax`, `/cards/codef/sync` | `src/app/api/v2/finance/tax-invoices/route.ts`<br>`src/app/api/v2/r/tax-invoices`<br>`src/app/api/v2/r/tax-transmission-attempts` (readOnly) | 세금계산서 등록 (`POST /api/v2/finance/tax-invoices` action: SAVE)<br>카드 스크래핑 동기화 → **없음** | 전환 필요 |
  | `[lang]/finance/tax-finance` | `src/hooks/tax-finance/useTaxInvoiceActions.ts` | 옛 v1 API (`useTaxInvoiceActions.ts:56`)<br>`/api/finance/tax/${path}` (issue, modify, cancel, status) | `src/app/api/v2/finance/tax-invoices/route.ts`<br>(action: ISSUE, CANCEL, STATUS) | 발행/취소/상태 확인<br>→ `src/app/api/v2/finance/tax-invoices/route.ts` | 전환 필요 |
  | `[lang]/finance/vat` | `src/app/[lang]/finance/vat/components/VatContent.tsx` | 옛 v1 API (`VatContent.tsx:58`)<br>`/api/finance/vat`<br>Firestore 직접 (`VatContent.tsx:70,84`)<br>`Companies/${cc}`, `TaxInvoices` | `src/app/api/v2/engines/vat/route.ts`<br>`src/app/api/v2/engines/vat/run/route.ts`<br>`src/app/api/v2/engines/vat/[id]/route.ts`<br>`src/app/api/v2/r/vat-returns`<br>`src/app/api/v2/r/vat-return-lines` (readOnly) | 엑셀 수동 업로드 (`/api/v2/finance/tax-invoices` 또는 fallback)<br>홈택스 자동 수집 트리거 → **없음** | 전환 필요 |
