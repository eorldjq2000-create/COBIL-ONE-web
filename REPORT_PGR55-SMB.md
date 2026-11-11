# REPORT: PGR55-SMB 소형 묶음 3건 완료 보고서

## 1. 개요 및 계약 정보
- **계약**: `PGR55-SMB` (소형 묶음 3건)
- **작업 범위**:
  1. 포털 미수 잔액(receivable_balance) 계산 시 DRAFT 전표를 제외하고 원장 명세와 동일하게 POSTED 조건 적용 (고아 open_item 호환)
  2. 권한 grant 없는 일반 직원 본인 출퇴근(CLOCK_IN / 오늘 조회) 가능 여부 PG 테스트 고정
  3. 결제 화면 거짓 표시 3곳 보정 (useBillingPricing endsOn 키 불일치, BillingOverview 미부여 토큰 가짜 10,000 표시를 '—'로 변경, PaymentConfirmationDoc amount_krw 결제 금액 반영)

---

## 2. 파일 목록 및 줄 수 (BOM 없음, 모두 200줄 이하)

| 파일 경로 | 작업 구분 | 줄 수 | BOM 여부 |
|---|---|---|---|
| `src/server/portal/w4/summary.ts` | 수정 | 62줄 | false |
| `src/app/[lang]/settings/billing/components/useBillingPricing.ts` | 수정 | 102줄 | false |
| `src/app/[lang]/settings/billing/components/BillingOverview.tsx` | 수정 | 25줄 | false |
| `src/components/billing/PaymentConfirmationDoc.tsx` | 수정 | 132줄 | false |
| `tests/pg/pgr55_portal_summary_posted.test.ts` | 신규 | 179줄 | false |
| `tests/pg/pgr55_self_attendance_noperm.test.ts` | 신규 | 74줄 | false |
| `src/app/[lang]/settings/billing/__tests__/pgr55_billing_honest.ui.test.tsx` | 신규 | 106줄 | false |
| `REPORT_PGR55-SMB.md` | 신규 | 본 문서 | false |

---

## 3. Verify 단계별 실행 결과

| 검증 단계 | 명령 | 결과 | 상세 |
|---|---|---|---|
| TypeScript 컴파일 | `npx tsc --noEmit -p .` | **PASS (exit 0)** | 0 에러 |
| PG 단위/통합 시험 | `npx vitest run -c vitest.pg.config.mts ...` | **PASS (exit 0)** | 6개 파일 27개 테스트 전체 통과 |
| UI 단위 시험 | `npx vitest run -c vitest.ui.config.mts ...` | **PASS (exit 0)** | 3개 파일 9개 테스트 전체 통과 |
| 라인 가드 (200줄) | `node scripts/harness/line-guard.mjs` | **PASS (exit 0)** | 200줄 초과 파일 개수: 0 (기준선: 0) |
| 모달 포털 가드 | `node scripts/harness/modal-portal-guard.mjs` | **PASS (exit 0)** | 1432 files scanned, 0 unportaled |
| 인라인 뷰 가드 | `node scripts/harness/view-inline-guard.mjs` | **PASS (exit 0)** | 0 violations found |
| 린트 | `npm run lint` | **PASS (exit 0)** | errors=0 warnings=220 max=220 |

---

## 4. 시험 이름별 PASS 목록

### [PG] `tests/pg/pgr55_portal_summary_posted.test.ts` (4/4 PASS)
- **P1 DRAFT 제외**: receivable_balance 는 POSTED 만 합산하여 100000 (DRAFT 50000 제외) - PASS
- **P2 명세와 일치**: 원장 명세 마지막 잔액과 요약 잔액이 일치 - PASS
- **P3 VOID 제외 유지**: AR POSTED 30000 VOID 추가 시 여전히 100000 - PASS
- **P4 AP 제외 유지**: AP POSTED 70000 추가 시 여전히 100000 - PASS

### [PG] `tests/pg/pgr55_self_attendance_noperm.test.ts` (3/3 PASS)
- **A1 일반 직원 출근**: grant 없는 직원도 본인 출근 기록 가능 (201, source MOBILE) - PASS
- **A2 일반 직원 오늘 조회**: grant 없는 직원도 본인 오늘 출퇴근 조회 가능 (200, events length 1) - PASS
- **A3 직원 행 없음**: member_id 행이 없는 회원은 404 EMPLOYEE_NOT_FOUND - PASS

### [PG] 기존 회귀 검증 (20/20 PASS)
- `tests/pg/pgr50_portal_bundle.test.ts`: 3/3 PASS
- `tests/pg/pgr47_portal_ledger_statement.test.ts`: 4/4 PASS
- `tests/pg/pgr48_portal_ledger_boundary.test.ts`: 4/4 PASS
- `tests/pg/pgr50_self_attendance_state.test.ts`: 9/9 PASS

### [UI] `src/app/[lang]/settings/billing/__tests__/pgr55_billing_honest.ui.test.tsx` (4/4 PASS)
- **U1 토큰 없음**: ai_token_balance undefined 면 10,000 표시 안 되고 '—' 표시 - PASS
- **U2 토큰 있음**: ai_token_balance 2500 이면 '2,500 Tokens' 표시 - PASS
- **U3 확인서 금액**: amount_krw 110,000 이 최종 결제 금액('110,000 원')에 반영됨 - PASS
- **U4 종료일 키**: serverRights.subscription.endsOn 을 읽어 trialDaysLeft 산출 (5 또는 6) - PASS

### [UI] 기존 회귀 검증 (5/5 PASS)
- `src/app/[lang]/settings/billing/__tests__/w4_subscription.ui.test.tsx`: 2/2 PASS
- `src/app/[lang]/settings/billing/__tests__/w4_refund.ui.test.tsx`: 3/3 PASS

---

## 5. 남은 막음 표

| 파일:줄 | 기다리는 기능 / 사유 |
|---|---|
| (없음) | 없음 |
