---
intent: "PGR34-HU4 — 조사 보고서(ag-inv-hu/REPORT_AG-INV-HU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/components/hr/HrPayrollList.tsx"
  - "src/hooks/hr/useInsuranceFiling.ts"
  - "src/app/[lang]/hr/withholding/page.tsx"
  - "src/hooks/hr/useYearEnd.ts"
  - "src/app/[lang]/hr/year-end/components/YearEndContent.tsx"
  - "src/app/[lang]/hr/insurances/components/HrInsurancesContent.tsx"
  - "src/components/hr/__tests__/hrPayroll.ui.test.tsx"
  - "tests/pg/w4_h_payroll.test.ts"
  - "REPORT_PGR34-HU4.md"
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

### [H-U4] 급여·4대보험·원천징수·연말정산 화면 연결 계약 (6개 파일)
- **intent**: 급여 결과 목록, 4대보험 원장, 원천징수 신고, 연말정산 뷰를 v2 engines 및 전용 action 엔드포인트로 연결
- **owns**:
  - `src/components/hr/HrPayrollList.tsx`
  - `src/hooks/hr/useInsuranceFiling.ts`
  - `src/app/[lang]/hr/withholding/page.tsx`
  - `src/hooks/hr/useYearEnd.ts`
  - `src/app/[lang]/hr/year-end/components/YearEndContent.tsx`
  - `src/app/[lang]/hr/insurances/components/HrInsurancesContent.tsx`
  - `src/components/hr/__tests__/hrPayroll.ui.test.tsx` (신규 제안)
  - `tests/pg/w4_h_payroll.test.ts`
- **실패하는 시험 후보**:
  - 이름: `should execute payroll calculation via /api/v2/engines/payroll/run and finalize withholding`
  - 단언:
    - `expect(payrollRunRes.status).toBe(200)` (POST `/api/v2/engines/payroll/run`)
    - `expect(withholdingRes.status).toBe(200)` (POST `/api/v2/engines/withholding/filing/run`)
    - `expect(insuranceListRes.status).toBe(200)` (GET `/api/v2/r/insurance-profiles`)
    - `expect(yearEndRunRes.status).toBe(200)` (POST `/api/v2/engines/withholding/year-end/run`)
- **서버가 "없음"이라 막히는 항목**:
  - 4대보험 공단 제출용 전산매체(EDI 서식) 생성 엔진은 부재하므로, 화면단에서는 단순 원장 조회 및 상태 전이까지만 연결하고 서식 내보내기는 보류 안내 유지.


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/hr/insurances` | `src/app/[lang]/hr/insurances/components/HrInsurancesContent.tsx` | 훅 호출 · `src/hooks/hr/useInsuranceFiling.ts:12`<br>훅 호출 · `useHrRows('employees')`<br>컴포넌트 · `HrPending` (`"4대보험 계산·신고"`) | 범용 프로필: `/api/v2/r/insurance-profiles`<br>범용 사건: `/api/v2/r/insurance-events`<br>범용 원장: `/api/v2/r/insurance-ledgers` (**readOnly**) | 쓰기 없음 (조회 전용 뷰)<br>(전용 액션: `POST /api/v2/hr/insurance` (`src/app/api/v2/hr/insurance/route.ts:5`)) | 부분 (v2 단독 + 일부 준비중) |
  | `[lang]/hr/insurances` | `src/hooks/hr/useInsuranceFiling.ts` | v2 훅 · `useHrRows('insurance-profiles')` (`src/hooks/hr/useInsuranceFiling.ts:13`)<br>v2 훅 · `useHrRows('insurance-events')` (`:14`)<br>v2 훅 · `useHrRows('insurance-ledgers')` (`:15`) | 범용 프로필: `/api/v2/r/insurance-profiles`<br>범용 사건: `/api/v2/r/insurance-events`<br>범용 원장: `/api/v2/r/insurance-ledgers` (**readOnly**) | 쓰기 없음 (조회 전용) | **완료 (v2 단독)** |
  | `[lang]/hr` | `src/components/hr/HrPayrollList.tsx` | v2 훅 · `useHrRows('payroll-results')` (`src/components/hr/HrPayrollList.tsx:10`)<br>v2 훅 · `useHrRows('employees')` (`:11`)<br>컴포넌트 · `HrPending` (`"급여 계산·등록·지급·마감"`) | 범용 급여결과: `/api/v2/r/payroll-results` (**readOnly**)<br>전용 엔진: `/api/v2/engines/payroll/run`<br>전용 액션: `POST /api/v2/hr/payroll-actions` | 쓰기 없음 (조회 전용 뷰)<br>(전용 액션 라우트 연결 대기) | 부분 (v2 단독 + 일부 준비중) |
  | `[lang]/hr/year-end` | `src/app/[lang]/hr/year-end/components/YearEndContent.tsx` | 훅 호출 · `src/hooks/hr/useYearEnd.ts:10`<br>v2 훅 · `useHrRows('employees')`<br>컴포넌트 · `HrPending` (`"연말정산 계산·공제 입력·확정·신고"`) | 범용 연말정산: `/api/v2/r/year-end-settlements` (**readOnly**)<br>전용 엔진: `POST /api/v2/engines/withholding/year-end/run`<br>전용 엔진단건: `POST /api/v2/engines/withholding/year-end/[id]` | 쓰기 없음 (조회 전용 뷰)<br>(전용 엔진 라우트 연결 대기) | 부분 (v2 단독 + 일부 준비중) |
  | `[lang]/hr/year-end` | `src/hooks/hr/useYearEnd.ts` | v2 훅 · `useHrRows('year-end-settlements')` (`src/hooks/hr/useYearEnd.ts:18`) | 범용 연말정산: `/api/v2/r/year-end-settlements` (**readOnly**) | 쓰기 없음 (조회 전용) | **완료 (v2 단독)** |
