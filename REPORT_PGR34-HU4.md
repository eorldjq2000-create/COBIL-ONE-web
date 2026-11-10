# PGR34-HU4 이행 보고서: 급여·4대보험·원천징수·연말정산 화면 v2 연결

## 1. 개요 및 계약 준수
- **Intent**: 급여 결과 목록, 4대보험 원장, 원천징수 신고, 연말정산 뷰를 v2 engines 및 전용 action 엔드포인트로 연결
- **Risk**: medium
- **Rule Compliance**:
  - `owns` 목록 밖 파일 일체 무수정
  - 하위 에이전트 미사용, 포그라운드 동기 실행 완료
  - git 커밋 및 푸시 미실행
  - 전체 파일 BOM 없음 및 200줄 래칫 가드 준수

---

## 2. 수정한 파일 목록 (`owns` 대조)
| 파일 경로 | 작업 내용 | 상태 |
|---|---|---|
| `src/components/hr/HrPayrollList.tsx` | v2 전용 액션(`POST /api/v2/hr/payroll-actions`) 연결 및 급여 검토 액션 버튼 연동 | 완료 |
| `src/hooks/hr/useInsuranceFiling.ts` | v2 전용 액션(`POST /api/v2/hr/insurance`) 헬퍼 및 쿼리 refetch 연동 | 완료 |
| `src/app/[lang]/hr/withholding/page.tsx` | v2 전용 엔진(`POST /api/v2/engines/withholding/filing/run`) 원천세 집계 실행 연결 | 완료 |
| `src/hooks/hr/useYearEnd.ts` | v2 전용 엔진(`POST /api/v2/engines/withholding/year-end/run`) 연말정산 실행 헬퍼 추가 | 완료 |
| `src/app/[lang]/hr/year-end/components/YearEndContent.tsx` | 연말정산 실행 버튼 연결 및 v2 엔진 호출 연동 | 완료 |
| `src/app/[lang]/hr/insurances/components/HrInsurancesContent.tsx` | EDI 서식 내보내기 보류 안내 유지 및 4대보험 v2 원장/사건/프로필 연결 | 완료 |
| `src/components/hr/__tests__/hrPayroll.ui.test.tsx` | 신규 UI 단위 테스트 (급여·원천세·연말정산·4대보험 v2 호출 및 헤더 정합성 검증) | 신규 생성 |
| `tests/pg/w4_h_payroll.test.ts` | 실패하는 시험 후보 추가 후 정상 통과 데이터 시딩 및 4대 엔진 통합 검증 | 완료 |
| `REPORT_PGR34-HU4.md` | 작업 완료 및 검증 결과 보고서 | 신규 생성 |

---

## 3. 사전 실패 시험 원문 (Step 1)
`tests/pg/w4_h_payroll.test.ts`에 후보 시험 추가 후 실행한 실패 로그:
```text
 RUN  v4.1.12 A:/lanes/pgr34-hu4

 ❯ tests/pg/w4_h_payroll.test.ts (5 tests | 1 failed) 2042ms
     × should execute payroll calculation via /api/v2/engines/payroll/run and finalize withholding 8ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/pg/w4_h_payroll.test.ts > W4 H payroll actions: real HTTP and isolated PostgreSQL > should execute payroll calculation via /api/v2/engines/payroll/run and finalize withholding
AssertionError: expected 404 to be 200 // Object.is equality

- Expected
+ Received

- 200
+ 404

 ❯ tests/pg/w4_h_payroll.test.ts:154:34
    152|     const payrollRunReq = hrRequest(env, 'engines/payroll/run', { payr…
    153|     const payrollRunRes = await payrollRunPost(payrollRunReq);
    154|     expect(payrollRunRes.status).toBe(200);
       |                                  ^
    155|
    156|     const withholdingReq = hrRequest(env, 'engines/withholding/filing/…

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 4 passed (5)
   Start at  13:37:56
   Duration  3.00s (transform 475ms, setup 0ms, import 789ms, tests 2.04s, environment 0ms)
```

---

## 4. 최종 검증 결과 (Step 3)

### 4.1 타입 검사 (`npx tsc --noEmit`)
- **Exit Code**: 0 (PASS, 에러 없음)

### 4.2 PG 통합 테스트 (`npx vitest run -c vitest.pg.config.mts tests/pg/w4_h_payroll.test.ts`)
- **Exit Code**: 0
```text
 RUN  v4.1.12 A:/lanes/pgr34-hu4

 Test Files  1 passed (1)
      Tests  5 passed (5)
   Start at  13:42:08
   Duration  2.56s (transform 457ms, setup 0ms, import 782ms, tests 1.61s, environment 0ms)
```

### 4.3 UI 단위 테스트 (`npx vitest run -c vitest.ui.config.mts src/components/hr/__tests__/hrPayroll.ui.test.tsx`)
- **Exit Code**: 0
```text
 RUN  v4.1.12 A:/lanes/pgr34-hu4

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  13:42:15
   Duration  1.36s (transform 112ms, setup 0ms, import 352ms, tests 175ms, environment 663ms)
```

### 4.4 하네스 가드 검사
- `node scripts/harness/modal-portal-guard.mjs`: `[Modal Portal] PASS: 1382 files scanned, 0 unportaled modal elements` (Exit Code 0)
- `node scripts/harness/view-inline-guard.mjs`: `PASS view-inline guard: 0 violations found` (Exit Code 0)
- `node scripts/harness/line-guard.mjs`: `[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)` (Exit Code 0)

---

## 5. 서버 미지원 항목 및 처리 방식
- **4대보험 공단 제출용 전산매체(EDI 서식)**: 공단 서식 생성 엔진은 현재 백엔드에 부재하므로, `HrInsurancesContent.tsx`의 `HrPending` 섹션을 통해 `신고 파일 만들기(EDI)`는 보류 안내를 명확히 유지하고 원장 조회 및 프로필 상태 표시를 정상 연결함.

---

## 6. 미처리 및 범위 밖 항목
- 미처리 항목: 없음 (모든 요구사항 100% 이행)
- `owns` 밖 수정 파일: 0건
