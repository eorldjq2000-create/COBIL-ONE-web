# PGR69-PAYSTMT 작업 보고서

## 1. 변경 및 신규 생성 파일 목록 (줄 수)

| 파일 경로 | 구분 | 전체 줄 수 | 내용 요약 |
|---|---|---|---|
| `src/app/globals.css` | 수정 | 452줄 | `@media print` 내 `.print-root` 인쇄 격리 및 바깥 요소 숨김 규칙 추가 |
| `src/components/billing/PaymentConfirmationDoc.tsx` | 수정 | 131줄 | 최상단 모달 div에 `print-root` 클래스 추가 |
| `src/app/[lang]/settings/billing/history/components/BillingHistoryContent.tsx` | 수정 | 190줄 | '기간별 내역 PDF' 버튼 추가, 오타 상호명(`(주)코빌원 ERP`)을 `BUSINESS_INFO.companyName`으로 수정, `PaymentStatementPrint` 모달 연결 |
| `src/components/billing/PaymentStatementPrint.tsx` | 신규 | 173줄 | 기간별 결제 내역서 인쇄/PDF 저장 모달 컴포넌트 (`print-root`, `ModalPortal`) |
| `src/components/billing/paymentStatement.logic.ts` | 신규 | 73줄 | 전체 결제 페이지네이션 조회(`fetchAllPayments`), 기간 유효성 검증, 필터링 및 요약 계산 순수 함수 로직 |
| `src/components/billing/paymentStatement.logic.test.ts` | 신규 | 84줄 | L1~L9 로직 단위 테스트 (페이징, KST 경계, 상태 필터링, 정렬, 요약, 기간 검증) |
| `src/components/billing/__tests__/paymentStatement.ui.test.tsx` | 신규 | 183줄 | U1~U7 UI 인터랙션 및 렌더링 테스트 |

---

## 2. §0 Red 단계 실패 목록

TDD 원칙에 따라 구현 전 작성하여 실행한 시험 실패 내역:
1. `src/components/billing/paymentStatement.logic.test.ts`:
   - 모듈 부재: `Error: Cannot find module './paymentStatement.logic' imported from paymentStatement.logic.test.ts`
2. `src/components/billing/__tests__/paymentStatement.ui.test.tsx`:
   - 컴포넌트 부재: `Error: Failed to resolve import "../PaymentStatementPrint"`
   - 미구현 상태에서 2개 테스트 스위트 정상 실패(Red) 확인 후 구현 착수.

---

## 3. Verify 검증 결과 (전체 exit code 0)

1. `npx tsc --noEmit -p .`: **exit 0**
2. `npm run typecheck:strict`: **exit 0**
3. `npx vitest run src/components/billing/paymentStatement.logic.test.ts`: **9 passed (exit 0)**
4. `npx vitest run -c vitest.ui.config.mts src/components/billing/__tests__/paymentStatement.ui.test.tsx "src/app/[lang]/settings/billing/__tests__/w4_refund.ui.test.tsx" "src/app/[lang]/settings/billing/__tests__/pgr55_billing_honest.ui.test.tsx"`: **14 passed (exit 0)** (회귀 테스트 2건 포함 전체 통과)
5. `node scripts/harness/line-guard.mjs`: **exit 0** (200줄 초과 파일 개수: 0)
6. `node scripts/harness/kst-guard.mjs`: **exit 0** (PASS)
7. `node scripts/harness/modal-portal-guard.mjs`: **exit 0** (PASS: 1434 files scanned, 0 unportaled modal elements)
8. `node scripts/harness/view-inline-guard.mjs`: **exit 0** (PASS: 0 violations found)
9. `node scripts/harness/direct-fetch-ratchet.mjs`: **exit 0** (PASS: 117개 < 기준선 129개)
10. `node scripts/harness/test-collection-guard.mjs`: **exit 0** (PASS: 미수집 4개)
11. `npm run lint`: **exit 0** (`[lint-flat] errors=0 warnings=206 max=220`)

---

## 4. 커밋 예정 사항
- owns 파일만 선별 커밋:
  - `src/app/globals.css`
  - `src/components/billing/PaymentConfirmationDoc.tsx`
  - `src/app/[lang]/settings/billing/history/components/BillingHistoryContent.tsx`
  - `src/components/billing/PaymentStatementPrint.tsx`
  - `src/components/billing/paymentStatement.logic.ts`
  - `src/components/billing/paymentStatement.logic.test.ts`
  - `src/components/billing/__tests__/paymentStatement.ui.test.tsx`
  - `REPORT_PGR69-PAYSTMT.md`
- 커밋 메시지: `feat(billing): PGR69 결제 확인서 인쇄 결함 수정 + 기간별 결제 내역서`
- push 미수행 (PLAN.md 지침 준수)
