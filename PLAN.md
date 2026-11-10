---
intent: "PGR34-HU2 — 조사 보고서(ag-inv-hu/REPORT_AG-INV-HU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/components/StaffManagement.tsx"
  - "src/hooks/useStaffManagement.ts"
  - "src/hooks/staff-management/staffActions.ts"
  - "src/components/staff/departments/useDepartments.ts"
  - "src/components/staff/departments/useDepartmentActions.ts"
  - "src/components/staff/MboPeriodManagementSection.tsx"
  - "src/components/staff/__tests__/staffManagement.ui.test.tsx"
  - "tests/pg/w4_h_staff_management.test.ts"
  - "REPORT_PGR34-HU2.md"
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

### [H-U2] 직원 관리·부서·조직·초대·인사이동 화면 연결 계약 (6개 파일)
- **intent**: 직원 목록/권한 관리 뷰에서 Firestore Users 및 Departments onSnapshot을 제거하고 `/api/v2/r/employees` 및 `/api/v2/r/departments`로 전환
- **owns**:
  - `src/components/StaffManagement.tsx`
  - `src/hooks/useStaffManagement.ts`
  - `src/hooks/staff-management/staffActions.ts`
  - `src/components/staff/departments/useDepartments.ts`
  - `src/components/staff/departments/useDepartmentActions.ts`
  - `src/components/staff/MboPeriodManagementSection.tsx`
  - `src/components/staff/__tests__/staffManagement.ui.test.tsx` (신규 제안)
  - `tests/pg/w4_h_staff_management.test.ts` (신규 제안)
- **실패하는 시험 후보**:
  - 이름: `should load employees via /api/v2/r/employees and update permissions without Firebase onSnapshot`
  - 단언:
    - `expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/api/v2/r/employees'), expect.anything())`
    - `expect(patchRes.status).toBe(200)` (PATCH `/api/v2/r/employees/${id}`)
    - `expect(firebaseOnSnapshotCalls).toBe(0)`
    - `expect(deptListRes.status).toBe(200)` (GET `/api/v2/r/departments`)
- **서버가 "없음"이라 막히는 항목**:
  - H-S의 `departments` v2 자원이 선행 배포되어야 부서 탭 연동 완료 가능.


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/hr` | `src/app/[lang]/hr/components/HrStaffFrame.tsx` | 컴포넌트 렌더링 · `StaffManagement` (`src/components/StaffManagement.tsx:17`) | 직원/조직 관리 뷰 | 탭 전환 핸들러 전달 | 레거시의존 |
  | `[lang]/hr` | `src/components/StaffManagement.tsx` | 훅 호출 · `src/hooks/useStaffManagement.ts:17` | 하위 컴포넌트 렌더링 | 다수 관리 액션 위임 | 레거시의존 |
  | `[lang]/hr` | `src/hooks/useStaffManagement.ts` | **Firestore 직접** · `Companies/{company_code}/BranchTransfers` onSnapshot (`src/hooks/useStaffManagement.ts:80`)<br>**Firestore 직접** · `Users` onSnapshot (`:87`)<br>옛 API · `GET /api/companies/branches` (`:63`) | 직원 목록: `/api/v2/r/employees`<br>지점 목록: `/api/v2/r/branches`<br>전용 초대: `/api/v2/invites`<br>부서 이동(`BranchTransfers`): **없음** | ① 권한 수정: 옛 `POST /api/hr/staff` (`:127`) → 대응 v2: `PATCH /api/v2/r/employees/[id]`<br>② 직원 승인: 옛 `POST /api/companies/approve-staff` → 대응 v2: `POST /api/v2/hr/employees`<br>③ 권한 해제: 옛 `POST /api/companies/staff-update` → 대응 v2: `POST /api/v2/r/resignations`<br>④ 지점 추가/삭제: 옛 `POST /api/companies/branches` → 대응 v2: `POST /api/v2/r/branches` | 레거시의존 |
  | `[lang]/hr` | `src/components/staff/departments/useDepartments.ts` | **Firestore 직접** · `Companies/{company_code}/Departments` onSnapshot (`src/components/staff/departments/useDepartments.ts:26`) | 대응 v2: **없음** (v2에 `departments` 자원 및 테이블 미등록) | 쓰기 없음 (구독 전용) | 레거시의존 |
  | `[lang]/hr` | `src/components/staff/departments/useDepartmentActions.ts` | 옛 API · `POST /api/hr/departments` (`src/components/staff/departments/useDepartmentActions.ts:25`) | 대응 v2: **없음** (v2 부서 자원 미구현) | 부서 생성(`CREATE`), 수정(`UPDATE`), 삭제(`DELETE`) | 레거시의존 |
  | `[lang]/hr` | `src/components/staff/MboPeriodManagementSection.tsx` | 옛 API · `GET /api/hr/mbo?type=PERIODS` (`src/components/staff/MboPeriodManagementSection.tsx:39`) | 평가주기: `GET /api/v2/r/evaluation-cycles` | ① 기간 생성: 옛 `POST /api/hr/mbo` (`action: CREATE_PERIOD`, `:64`) → 대응 v2: `POST /api/v2/r/evaluation-cycles`<br>② 기간 마감: 옛 `POST /api/hr/mbo` (`action: CLOSE_PERIOD`, `:102`) → 대응 v2: `POST /api/v2/r/evaluation-cycles/[id]/transition` | 레거시의존 |
  | `hr/departments/route.ts` | `useDepartmentActions.ts:25` 호출; 부서 생성/수정/삭제 | 대응 v2: **없음** (부서 마스터 `departments` v2 자원 부재) | **서버 결손**. 신규 v2 자원 `departments` 등록 필수. |
  | `hr/mbo/route.ts` | `MboPeriodManagementSection.tsx:39, 64, 102` 호출; MBO 평가기간 생성/마감 | `GET/POST /api/v2/r/evaluation-cycles`<br>`POST /api/v2/r/evaluation-cycles/[id]/transition` | 범용 자원 및 전이 라우트로 매핑 완료. |
  | `hr/staff/route.ts` | `useStaffManagement.ts:127`, `staffActions.ts:31` 호출; 직원 권한/직급/사번 수정 | `PATCH /api/v2/r/employees/[id]` (`src/app/api/v2/r/[resource]/[id]/route.ts:54`)<br>`POST /api/v2/hr/employees` | 범용 자원 수정 라우트로 100% 매핑 가능. |
