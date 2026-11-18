# PGR97A-AUTH-FIN 이행 보고서

## 1. 개요
- **목적**: 재무 화면 15개 파일에서 v2 API 호출 시 전역 `fetch`를 호출하며 `Authorization` 헤더가 누락되어 401 오류가 발생하는 문제를 해결.
- **조치**: 표에 명시된 29곳의 호출부를 공통 함수 `v2AuthFetch`로 교체하여 Supabase 접근 토큰(Bearer)을 안전하게 첨부하도록 전환. (옛 경로 `/api/finance/...`는 원본 유지, `useBankReconcile.ts`는 URL 분기 특례 적용)

---

## 2. §0 구현 전 실패 테스트 결과 요약 (TDD 증적)

`src/hooks/__tests__/fu4BudgetExpense.test.ts`와 `src/hooks/__tests__/fu3BankTreasury.test.ts`에 Supabase Bearer 토큰 검증 테스트를 추가한 뒤, 구현 전에 실행하여 두 테스트 모두 실패함을 기계적으로 확인하였습니다:

```
⎯⎯⎯⎯⎯⎯⎯ Failed Tests 2 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/hooks/__tests__/fu3BankTreasury.test.ts > F-U3: Bank Reconcile & Treasury v2 transition > bankrec v2 호출에만 Bearer
AssertionError: expected null to be 'Bearer tok-b' // Object.is equality

- Expected:
"Bearer tok-b"

+ Received:
null

 ❯ src/hooks/__tests__/fu3BankTreasury.test.ts:170:68
    170|       expect(new Headers(v2Call[1]?.headers).get('Authorization')).toBe('Bearer tok-b');

 FAIL  src/hooks/__tests__/fu4BudgetExpense.test.ts > F-U4: 예산 관리, 법인카드 & 경비 v2 전환 테스트 > v2 예산 조회에 Supabase Bearer 를 붙인다
AssertionError: expected null to be 'Bearer tok-a' // Object.is equality

- Expected:
"Bearer tok-a"

+ Received:
null

 ❯ src/hooks/__tests__/fu4BudgetExpense.test.ts:107:72
    107|       expect(new Headers(budgetCall[1]?.headers).get('Authorization')).toBe('Bearer tok-a');

 Test Files  2 failed (2)
      Tests  2 failed | 5 passed (7)
```

---

## 3. 파일별 `v2AuthFetch` 호출 개수 (총 29개)

| 파일 | 줄 번호 | v2AuthFetch 개수 | 비고 |
|---|---|:---:|---|
| `src/app/[lang]/finance/bank/components/BankContent.tsx` | :52 | 1 | 옛 경로(:73, :96) 유지 |
| `src/app/[lang]/finance/cards/components/CardsContent.tsx` | :45, :81, :100 | 3 | v2 호출 3곳 교체 |
| `src/app/[lang]/finance/fixed-assets/components/useFixedAssets.ts` | :22, :51, :79, :111 | 4 | 자산/처분/감가상각 4곳 교체 |
| `src/components/finance/bank/BankCreateAccountModal.tsx` | :40 | 1 | 옛 경로(:61) 유지 |
| `src/components/finance/budget/BudgetEntriesPanel.tsx` | :38 | 1 | v2 호출 1곳 교체 |
| `src/components/finance/CashFlowForecastPanel.tsx` | :38 | 1 | 옛 경로(:68) 유지 |
| `src/components/finance/ledger/useGeneralLedger.ts` | :77, :148 | 2 | 옛 경로(:33) 유지 |
| `src/hooks/finance/useBankReconcile.ts` | :26 | 1 | §2 특례: URL 접두어 분기 적용 |
| `src/hooks/tax-finance/useTaxInvoiceActions.ts` | :65 | 1 | v2 세금계산서 액션 교체 |
| `src/hooks/useBudgetControl.ts` | :70, :110, :165 | 3 | 옛 경로(:95, :127, :140, :153) 유지 |
| `src/hooks/useExpenseDashboard.ts` | :83, :111 | 2 | 비용 생성/삭제 2곳 교체 |
| `src/hooks/useFinanceDashboard.ts` | :45, :58 | 2 | 대시보드/손익KPI 2곳 교체 |
| `src/hooks/useInventoryValuation.ts` | :22, :46 | 2 | 재고평가/잔액 2곳 교체 |
| `src/hooks/useTaxFinance.tsx` | :35, :85 | 2 | 거래처/세금계산서 2곳 교체 |
| `src/hooks/useTreasuryFlows.ts` | :45, :85, :132 | 3 | 자금계획/요약/항목등록 3곳 교체 |
| **합계** | - | **29** | **누락 및 오적용 0건** |

---

## 4. 검증 결과 (`verify` 명령 전수 점검)

| 명령 | 결과 | 상세 내용 |
|---|:---:|---|
| `npx tsc --noEmit -p .` | **PASS (exit 0)** | TypeScript 엄격 타입체크 0 에러 |
| `npx vitest run src/hooks/__tests__/fu1LedgerJournal.test.ts src/hooks/__tests__/fu3BankTreasury.test.ts src/hooks/__tests__/fu4BudgetExpense.test.ts src/hooks/__tests__/fu5TaxVatAssets.test.ts` | **PASS (exit 0)** | 4개 테스트 파일 13개 테스트 전원 통과 |
| `npx vitest run -c vitest.ui.config.mts src/components/finance` | **PASS (exit 0)** | 5개 UI 테스트 파일 25개 테스트 전원 통과 |
| `node scripts/harness/line-guard.mjs` | **PASS (exit 0)** | 200줄 초과 파일 개수 0개 (fu3BankTreasury 195줄로 래칫 통과) |
| `node scripts/harness/direct-fetch-ratchet.mjs` | **PASS (exit 0)** | 직접 fetch 호출 파일 수 108개 <= 기준선 129개 |
| `node scripts/harness/view-inline-guard.mjs` | **PASS (exit 0)** | 0 violations found |
| `node scripts/harness/modal-portal-guard.mjs` | **PASS (exit 0)** | 1443 files scanned, 0 unportaled modal elements |
| `npm run lint` | **PASS (exit 0)** | errors=0 warnings=220 max=220 |

---

## 5. 변경 파일 목록 (Only owns 준수)

- `src/app/[lang]/finance/bank/components/BankContent.tsx`
- `src/app/[lang]/finance/cards/components/CardsContent.tsx`
- `src/app/[lang]/finance/fixed-assets/components/useFixedAssets.ts`
- `src/components/finance/bank/BankCreateAccountModal.tsx`
- `src/components/finance/budget/BudgetEntriesPanel.tsx`
- `src/components/finance/CashFlowForecastPanel.tsx`
- `src/components/finance/ledger/useGeneralLedger.ts`
- `src/hooks/finance/useBankReconcile.ts`
- `src/hooks/tax-finance/useTaxInvoiceActions.ts`
- `src/hooks/useBudgetControl.ts`
- `src/hooks/useExpenseDashboard.ts`
- `src/hooks/useFinanceDashboard.ts`
- `src/hooks/useInventoryValuation.ts`
- `src/hooks/useTaxFinance.tsx`
- `src/hooks/useTreasuryFlows.ts`
- `src/hooks/__tests__/fu4BudgetExpense.test.ts`
- `src/hooks/__tests__/fu3BankTreasury.test.ts`
- `REPORT_PGR97A-AUTH-FIN.md`
