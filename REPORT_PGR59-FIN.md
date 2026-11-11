# PGR59-FIN 완료 보고서

## 1. 바뀐 파일 및 라인 수

| 파일 경로 | 작업 구분 | 라인 수 | Line Guard (200줄 이하) |
|---|---|---|---|
| `src/server/finance/w4/monthLock.ts` | 신규 생성 | 61줄 | PASS |
| `src/app/api/v2/finance/month-locks/route.ts` | 신규 생성 | 24줄 | PASS |
| `src/hooks/finance/useMonthLock.ts` | 수정 | 94줄 | PASS |
| `src/hooks/finance/useClientLedger.ts` | 수정 | 166줄 | PASS |
| `src/hooks/finance/useLedgerAllocations.ts` | 수정 | 171줄 | PASS |
| `src/hooks/__tests__/fu2OpenItemAging.test.ts` | 수정 | 132줄 | PASS |
| `src/hooks/v2/pgr59FinanceHooks.test.ts` | 신규 생성 | 151줄 | PASS |
| `tests/pg/pgr59_month_lock.test.ts` | 신규 생성 | 177줄 | PASS |
| `REPORT_PGR59-FIN.md` | 신규 생성 | - | PASS |

## 2. Verify 단계별 실행 결과

| 단계 | 명령 | 결과 | 상세 |
|---|---|---|---|
| 1 | `npx tsc --noEmit -p .` | exit 0 | TypeScript 전체 컴파일 에러 0건 통과 |
| 2 | `npx vitest run -c vitest.pg.config.mts tests/pg/pgr59_month_lock.test.ts` | exit 0 | 7 passed (7 tests) |
| 3 | `npx vitest run -c vitest.ui.config.mts src/hooks/v2/pgr59FinanceHooks.test.ts` | exit 0 | 7 passed (7 tests) |
| 4 | `npx vitest run src/hooks/__tests__/fu2OpenItemAging.test.ts` | exit 0 | 2 passed (2 tests) |
| 5 | `node scripts/harness/line-guard.mjs` | exit 0 | 200줄 초과 파일 0건 (기준선: 0) PASS |
| 6 | `npm run lint` | exit 0 | errors=0 warnings=206 max=220 PASS |

## 3. 시험 이름별 PASS 내역

### `tests/pg/pgr59_month_lock.test.ts`
- PASS: M1 없음: memberA aal2 GET /api/v2/finance/month-locks?month=2026-10 (200, 기본 상태 반환)
- PASS: M2 잠금: memberA aal2 POST {month: 2026-10, locked: true} (200, ACCOUNTING 잠금 생성)
- PASS: M3 해제: 같은 POST locked:false (새 키) (200, is_locked false, updated_by 기록)
- PASS: M4 다시 잠금: locked:true (200, 행 수 1 유지, locked_at 갱신)
- PASS: M5 권한 없음: 읽기전용 aal2 POST locked:true (403 FORBIDDEN)
- PASS: M6 MFA: memberA aal1 POST (403 MFA_REQUIRED)
- PASS: M7 형식: POST month 2026-13 과 2026-1 (400 VALIDATION_ERROR)

### `src/hooks/v2/pgr59FinanceHooks.test.ts`
- PASS: H1 요약 v2: openitem/balances 와 r/parties 가 v2Fetch 로 호출되고 요약 생성 (전역 fetch 0회)
- PASS: H2 요약 실패: balances reject 시 빈 배열 반환하고 옛 경로로 넘어가지 않음 (전역 fetch 0회)
- PASS: H3 거래처 등록: addCounterparty 가 v2Fetch POST 로 호출되고 reject 시 그대로 reject (전역 fetch 0회)
- PASS: H4 월 마감 조회: useMonthLock(2026-10) 이 v2Fetch 로 조회 (전역 fetch 0회)
- PASS: H5 월 마감 변경: setMonthLock(2026-10, false) 가 v2Fetch POST 로 호출 (전역 fetch 0회)
- PASS: H6 반제 실행: applyAllocations 가 v2Fetch openitem/run 으로 호출 (Idempotency-Key 검증)
- PASS: H7 연령: fetchAging 이 v2Fetch openitem/aging 경로로 호출

### `src/hooks/__tests__/fu2OpenItemAging.test.ts`
- PASS: should load aging analysis from v2 openitem aging engine
- PASS: should execute allocation through v2 openitem run

## 4. §0 구현 전 실패 확인 내역

- `src/hooks/v2/pgr59FinanceHooks.test.ts`:
  - 구현 전 실행 결과: 7 tests failed (H1, H2, H3, H4, H5, H6, H7) — 기존 훅들이 전역 fetch 호출 및 구버전 분기를 타면서 실패 확인.
- `tests/pg/pgr59_month_lock.test.ts`:
  - 구현 전 실행 결과: 라우트 모듈 `../../src/app/api/v2/finance/month-locks/route` 미존재로 실패 확인.

## 5. 남은 막음 표 (v2 엔드포인트 대기)

| 파일:줄 | 기능 | 호출 대상 (옛 경로) | 대기 중인 v2 서버 |
|---|---|---|---|
| `src/hooks/finance/useClientLedger.ts:62` | 원장 거래 상세 조회 | `GET /api/finance/ledger?side=...&client_id=...` | `/api/v2/engines/openitem/details` 또는 `/api/v2/finance/ledger/details` |
| `src/hooks/finance/useClientLedger.ts:84` | 거래 상세 더보기 | `GET /api/finance/ledger?side=...&cursor=...` | 커서 기반 v2 원장 상세 조회 API |
| `src/hooks/finance/useClientLedger.ts:140` | 원장 수기 등록 | `POST /api/finance/ledger/manual` | `/api/v2/finance/journal-entries` 또는 `/api/v2/engines/openitem/manual` |
| `src/hooks/finance/useLedgerAllocations.ts:27` | 반제 대상 자동 제안 | `GET /api/finance/ledger/suggest?side=...&client_id=...` | `/api/v2/engines/openitem/suggest` |
| `src/hooks/finance/useLedgerAllocations.ts:79` | 반제 해제 (Void) | `POST /api/finance/ledger/allocations/[id]/void` | `/api/v2/engines/openitem/[id]/cancel` |

## 6. 금지 사항 및 제약 검증

- `src/server/finance/w4/period.ts:24-28` 수정 금지: 미수정 (git diff 0건).
- owns 밖 파일 수정 금지: owns 목록 8개 파일 + REPORT_PGR59-FIN.md + PLAN.md 외 파일 변경 없음.
- 옛 Firestore 경로로 넘어가는 fallback 분기: `useClientLedger.ts`, `useMonthLock.ts`에서 완전 제거 완료.
- 회계 잠금 권한 검증: AAL2 및 `('approve', 'module_closing_lock')` RBAC 정상 방어 확인.
