---
intent: "PGR66-STAFF: 직원 직급·근무형태를 v2 에 실제 저장(지금은 항상 기본값 표시) + 직원 목록 v2 호출에 회사 헤더 + OEE 문구 쉽게 + World Class 표시 조건"
risk: medium
owns:
  - db/migrations/0058_employee_rank_work_type.sql
  - src/server/resources/domains/hr_approval_hr1.ts
  - src/server/hr/employeeProfile.ts
  - src/app/api/v2/hr/employees/[id]/profile/route.ts
  - src/hooks/useStaffManagement.ts
  - src/hooks/staff-management/staffActions.ts
  - src/hooks/staff-management/staffActions.v2.test.ts
  - tests/pg/pgr66_employee_profile.test.ts
  - src/app/[lang]/production/equipment/components/OeeRecordPanel.tsx
  - src/components/dashboard/custom/CustomDashboardMetricsExtra.tsx
  - src/components/dashboard/custom/customWidgetOptions.ts
  - src/components/common/manual/manualDrawerData.ts
  - src/locales/ko.json
  - src/locales/en.json
  - src/locales/ja.json
  - src/locales/zh.json
  - REPORT_PGR66-STAFF.md
owns_source: "클로드 조사: changeRankAction·changeWorkTypeAction 호출부는 src/hooks/useStaffManagement.ts:195-196 하나(grep changeRankAction src). employeesResource 는 src/server/resources/domains/hr_approval_hr1.ts:17-42, 범용 라우트 src/app/api/v2/r/[resource]/route.ts 가 listColumns 로 응답. OEE 문구는 OeeRecordPanel.tsx:20,24,29,32 / CustomDashboardMetricsExtra.tsx:99-100,104-106,114-116 / customWidgetOptions.ts:77-78 / manualDrawerData.ts:117-122. 기존 수정 11개 + 새 파일 6개."
tests_checked: "직원 화면: src/components/staff/__tests__/staffManagement.ui.test.tsx(199줄) 는 @/lib/v2/auth 를 이미 목(:46-53)으로 두고 fetch 목이 '/api/v2/r/employees' 를 받는다(:68) — v2Fetch 로 바꿔도 통과해야 하며 수정 금지(verify 포함). OEE 문구를 단언하는 시험 없음(grep 'World Class\\|ISO 22400\\|v2 표준화' src --include=*.test.*: src/app/api/all-modules-enterprise.test.ts:77 은 계산 시험 제목뿐, 수정 금지). manualTour.test.ts·customDashboard.ui.test.tsx 는 verify 에 포함, 수정 금지."
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr66_employee_profile.test.ts tests/pg/aal2_sensitive.test.ts && npx vitest run src/hooks/staff-management src/components/common/manual src/app/api/all-modules-enterprise.test.ts && npx vitest run -c vitest.ui.config.mts src/components/staff/__tests__/staffManagement.ui.test.tsx src/components/dashboard/__tests__/customDashboard.ui.test.tsx && npm run check-i18n && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/route-params-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR66-STAFF 직원 직급·근무형태 실제 저장 + OEE 문구

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- 표 `app.employee`(`db/migrations/0001_init.sql:1937-1951`)에 직급·근무형태 칸이 없다. 최신 마이그레이션은 0057.
- `src/server/resources/domains/hr_approval_hr1.ts:17-42` employeesResource: requireMfa true, updateSchema 는 member_id·name·hired_on·terminated_on 만(:29-32), listColumns `['employee_no','name','member_id','hired_on','terminated_on']`(:33), `editableStatuses: ['ONBOARDING']`(:40) — ACTIVE 직원은 범용 PATCH 로 못 고친다.
- 화면은 칸이 이미 있다(`src/components/staff/StaffTable.tsx:115-116`, `StaffTableRow.tsx:110,128`). 훅 `src/hooks/useStaffManagement.ts:76-93` 이 `apiFetch("/api/v2/r/employees?limit=200")` 로 읽고 `rank: d.role === "master" ? "대표" : (d.rank || "사원")`(:84), `work_type: d.work_type || "근무자"`(:89) — 응답에 칸이 없어 **늘 기본값**이다.
- `apiFetch`(`src/lib/apiClient.ts:9-46`)는 `x-company-id`·`Idempotency-Key` 를 붙이지 않는다. `defineRoute`(`src/server/http/defineRoute.ts:36,41`)는 둘이 없으면 400. 그래서 목록 GET 도 400 이 난다. `v2Fetch(path, { companyId, method, body })`(`src/lib/v2/client.ts:47`)는 둘 다 붙이고 실패하면 V2Error 를 던진다. 훅에서 회사 ID 는 `me?.currentCompanyId ?? appUser?.company_id`(:57 과 같은 식).
- 저장: `src/hooks/staff-management/staffActions.ts:75-95` changeWorkTypeAction, `:97-124` changeRankAction — `callApi` 로 `/api/v2/r/employees/:id` PATCH, 실패하면 `.catch(() => null)` 뒤 **레거시 `/api/hr/staff`(Firebase)로 조용히 저장**한다. 직급 가중치 검사 :98-104 는 그대로 둔다. `toast` 는 `sonner`(:2).
- 허용 값: 직급 `src/constants/rankWeight.ts:1` RankType 10개(사원·주임·대리·과장·차장·팀장·부장·지점장·이사·대표) — '대표' 는 훅이 role master 에서 만든다. 근무형태 `src/hooks/staff-management/types.ts:3` WorkType 4개(근무자·퇴직자·프리랜서·알바).
- 라우트 본보기: `src/app/api/v2/crm/ocr/business-card/[id]/route.ts`(params 를 `(ctx as any).params` 로 읽음), 권한 `action`/`resourceType`/`requireMfa` 는 `src/app/api/v2/ai/policy/route.ts:22-30` 과 `defineRoute.ts:16-18,35`.
- PG 시험 도구: `tests/pg/fixtures/pgr3_0_fixture.ts` initTestDb·adminConfig·createTestToken(uid, { aal })·makeReq(:147, idemKey 포함). 권한 부여 INSERT 본보기 :103-107(`app.permission_grant`, action, resource_type, scope_type 'COMPANY'). seed 에 companyAId·companyBId·memberAId·userAId·userNoPermId 가 있다.
- 문구 사전: `src/locales/{ko,en,ja,zh}.json` 평면 JSON, 키 = 한국어 원문. `t('원문')` 은 키가 없으면 check-i18n 이 잡는다. 기존 키 '준비 중'(ko :6733, en "Preparing") 있다.
- **OEE 화면 중 `src/app/[lang]/dashboard/viewer/page.tsx` 는 숫자 전체가 고정값인 시연 화면이라 이번 범위가 아니다 — 손대지 마라.**

## §0 할 일 1번: 실패하는 시험부터
`tests/pg/pgr66_employee_profile.test.ts`(200줄 이하)를 먼저 쓰고 §1 전에 P1·P2 가 실패하는지 확인해 보고서에 적는다. 셋업: initTestDb('pgr66_emp'), 관리자 Client 로 companyA 직원 1행(status 'ACTIVE', employee_no 'E66', name '김직원', hired_on '2026-01-01')과 companyB 직원 1행 INSERT, memberA 에 `update`·`read` × `employee` 권한 INSERT. 토큰: `aal2 = createTestToken(env.seed.userAId, { aal: 'aal2' })`, `aal1`, `noPerm = createTestToken(env.seed.userNoPermId, { aal: 'aal2' })`. 호출: `PATCH(makeReq({ method: 'PATCH', url: '/api/v2/hr/employees/' + id + '/profile', token, companyId: env.seed.companyAId, body, idemKey: crypto.randomUUID() }), { params: Promise.resolve({ id }) })`.

| 이름 | 입력 | 기대 |
|---|---|---|
| P1 | aal2, `{ rank: '과장', work_type: '프리랜서' }` | 200, body `{ id, rank: '과장', work_type: '프리랜서' }`; DB 행 rank '과장', work_type '프리랜서' |
| P2 | P1 뒤 범용 `GET /api/v2/r/employees`(aal2, `src/app/api/v2/r/[resource]/route.ts` GET, params resource 'employees') | 그 직원 행에 rank '과장', work_type '프리랜서' |
| P3 | `{ work_type: '알바' }` 만 | 200, rank 는 '과장' 그대로 |
| P4 | `{ rank: '대표' }`, `{ rank: '회장' }`, `{ work_type: '정규직' }`, `{}`, `{ rank: '과장', extra: 1 }` | 다섯 개 모두 400 VALIDATION_ERROR, DB 그대로 |
| P5 | aal1 | 403 MFA_REQUIRED, DB 그대로 |
| P6 | noPerm | 403, DB 그대로 |
| P7 | companyB 직원 id 를 companyA 헤더로 | 404 EMPLOYEE_NOT_FOUND, companyB 행 그대로 |
| P8 | 관리자 Client 로 `UPDATE app.employee SET rank = '회장'` | CHECK 위반 오류 |

## §1 서버
1. `db/migrations/0058_employee_rank_work_type.sql`: `ALTER TABLE app.employee ADD COLUMN IF NOT EXISTS rank text CHECK (rank IN ('사원','주임','대리','과장','차장','팀장','부장','지점장','이사'))`, `ADD COLUMN IF NOT EXISTS work_type text CHECK (work_type IN ('근무자','퇴직자','프리랜서','알바'))`. 둘 다 NULL 허용, 기본값 없음.
2. `src/server/resources/domains/hr_approval_hr1.ts:33` listColumns 끝에 `'rank', 'work_type'` 추가. updateSchema·editableStatuses 는 바꾸지 마라.
3. `src/server/hr/employeeProfile.ts`(새 파일): `employeeProfileSchema = z.object({ rank: z.enum([...9개]).optional(), work_type: z.enum([...4개]).optional() }).strict().refine(v => v.rank !== undefined || v.work_type !== undefined)`. `updateEmployeeProfile(client, companyId, memberId, id, input)`: `UPDATE app.employee SET rank = COALESCE($3, rank), work_type = COALESCE($4, work_type), updated_at = clock_timestamp(), updated_by = $5 WHERE id = $1 AND company_id = $2 AND cancelled_at IS NULL RETURNING id, rank, work_type`; 0행이면 `HttpError(404, 'EMPLOYEE_NOT_FOUND', '직원을 찾을 수 없습니다')`. (`updated_by` 칸 이름은 `_record_template` 그대로 — 다르면 그 표의 실제 이름을 쓴다.)
4. `src/app/api/v2/hr/employees/[id]/profile/route.ts`(새 파일): `export const PATCH = defineRoute({ method: 'PATCH', action: 'update', resourceType: 'employee', requireMfa: true, schema: employeeProfileSchema, handler })`, id 는 `(ctx as any).params` 에서, 없으면 400.

## §2 화면 연결
1. `src/hooks/useStaffManagement.ts` loadEmployees(:74-100): `apiFetch(...)` + `res.ok` + `res.json()` 을 `const data = await v2Fetch<{ rows: any[] }>("/api/v2/r/employees?limit=200", { companyId: me?.currentCompanyId ?? appUser?.company_id })` 로 바꾼다. 매핑 :80-93 은 그대로. `useCallback` 의존성에 `me?.currentCompanyId, appUser?.company_id` 추가. :195-196 호출에 회사 ID 를 마지막 인자로 넘긴다. 파일은 200줄 이하.
2. `src/hooks/staff-management/staffActions.ts`: changeWorkTypeAction(:75)·changeRankAction(:97) 시그니처 끝에 `companyId: string | undefined` 추가. 본문의 callApi PATCH + 레거시 폴백을 `await v2Fetch(`/api/v2/hr/employees/${user.uid}/profile`, { method: 'PATCH', companyId, body: JSON.stringify({ work_type: type }) })`(직급은 `{ rank }`)로 바꾼다. 실패하면 catch 에서 기존 문구('근무형태 변경 실패'·'직급 변경 실패')로 `toast.error`. **이 두 함수에서 `/api/hr/staff` 호출을 없앤다**(v2 실패를 Firebase 저장으로 숨기지 않는다). 다른 함수는 건드리지 마라.
3. `src/hooks/staff-management/staffActions.v2.test.ts`(새 파일, node 환경): `vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))`, `setAuthProviderForTest(fakeAuth().provider)`(`src/lib/v2/auth`, `src/lib/v2/__tests__/fixtures` — `src/lib/v2/client.test.ts:1-13` 본보기), fetch 는 `vi.stubGlobal`. callApi 는 `vi.fn()`.
   - A1 changeRankAction(callApi, { uid: 'emp-1', user_name: '김' }, '과장', { role: 'master' }, 'company-a') → fetch 1회, 주소 `/api/v2/hr/employees/emp-1/profile`, method PATCH, 헤더 x-company-id 'company-a'·Idempotency-Key 있음, 본문 `{ rank: '과장' }`; callApi 0회; toast.success 1회.
   - A2 fetch 가 403 → toast.error('직급 변경 실패') 1회, callApi 0회.
   - A3 changeWorkTypeAction(..., '프리랜서', 'company-a') → 본문 `{ work_type: '프리랜서' }`, callApi 0회.
   - A4 changeRankAction 에서 본인보다 높은 직급(appUser `{ role: 'staff', rank: '대리' }`, 대상 '과장') → fetch 0회, toast.error 1회(기존 :101-103 동작 유지).

## §3 OEE 문구 (뜻은 같고 쉬운 말로)
각 줄의 `t('옛 문구')` 를 `t('새 문구')` 로 바꾸고, 새 키를 ko(값=키)·en·ja·zh 에 아래 번역으로 추가한다. 옛 키는 지우지 마라.

| 위치 | 새 문구(ko) | en | ja | zh |
|---|---|---|---|---|
| OeeRecordPanel.tsx:20, CustomDashboardMetricsExtra.tsx:99 | 설비 종합 효율 | Overall equipment efficiency | 設備総合効率 | 设备综合效率 |
| OeeRecordPanel.tsx:24 (`v2 준비 중`) | 준비 중 (기존 키) | — | — | — |
| OeeRecordPanel.tsx:29 | 설비 효율 집계 준비 중 | Equipment efficiency tracking coming soon | 設備効率の集計を準備中です | 设备效率统计准备中 |
| OeeRecordPanel.tsx:32 | 설비가 얼마나 잘 돌아가는지 보여 주는 지표를 준비하고 있습니다. 곧 이 화면에서 볼 수 있습니다. | We are preparing an indicator that shows how well your equipment runs. You will see it here soon. | 設備の稼働状況を示す指標を準備しています。まもなくこの画面で確認できます。 | 我们正在准备显示设备运行状况的指标，很快即可在此页面查看。 |
| CustomDashboardMetricsExtra.tsx:100 | 계획한 시간 동안 설비가 멈추지 않고, 제 속도로, 좋은 제품을 만든 정도입니다. 85% 이상이면 아주 좋은 수준입니다. | How much of the planned time your equipment ran without stopping, at full speed, making good products. 85% or more is excellent. | 計画した時間に、設備が止まらず、本来の速度で良品を作れた割合です。85%以上なら非常に良い水準です。 | 在计划时间内设备不停机、按正常速度生产合格品的程度。85%以上为非常好的水平。 |
| CustomDashboardMetricsExtra.tsx:104-106 배지 `ISO 22400`(하드코딩) | `{t('국제 기준')}` | International standard | 国際基準 | 国际标准 |
| CustomDashboardMetricsExtra.tsx:115 | 아주 좋은 가동 상태 | Running very well | 非常に良い稼働状態 | 运行状态非常好 |
| customWidgetOptions.ts:77 | 생산 설비 종합 효율 | Production equipment efficiency | 生産設備総合効率 | 生产设备综合效率 |
| customWidgetOptions.ts:78 | 설비가 잘 돌아가는지 한눈에 보는 지표 | See at a glance how well your equipment runs | 設備の稼働状況がひと目でわかる指標 | 一目了然地查看设备运行状况的指标 |
| manualDrawerData.ts:117 | 설비 종합 효율 관리 | Equipment efficiency management | 設備総合効率の管理 | 设备综合效率管理 |
| manualDrawerData.ts:118 `badge: "World Class"` | `badge: t("목표 85%")` | Target 85% | 目標85% | 目标85% |
| manualDrawerData.ts:119 | 설비가 멈추지 않고, 제 속도로, 좋은 제품을 만드는 정도를 계산해 85% 이상을 지키도록 돕습니다. | Calculates how well equipment runs without stopping, at full speed, making good products, and helps you stay at 85% or more. | 設備が止まらず、本来の速度で良品を作れているかを計算し、85%以上の維持を支援します。 | 计算设备不停机、按正常速度生产合格品的程度，帮助保持在85%以上。 |
| manualDrawerData.ts:121 | 계획한 가동 시간, 멈춘 시간, 제품 하나를 만드는 시간, 좋은 제품 수를 넣으면 설비 효율을 계산합니다. | Enter planned run time, stopped time, time per product, and good product count to calculate equipment efficiency. | 計画稼働時間、停止時間、1個あたりの製造時間、良品数を入力すると設備効率を計算します。 | 输入计划运行时间、停机时间、单件生产时间和合格品数量即可计算设备效率。 |
| manualDrawerData.ts:122 | 설비 효율이 85% 이상이면 '아주 좋음' 표시가 붙습니다. | Equipment efficiency of 85% or more is marked 'Excellent'. | 設備効率が85%以上なら「非常に良い」と表示されます。 | 设备效率达到85%以上时会显示"非常好"。 |

추가: `CustomDashboardMetricsExtra.tsx:114-116` 의 '아주 좋은 가동 상태' 줄은 `Number(oeeSummary.oeePercent) >= 85` 일 때만 보이게 감싼다(지금은 값과 상관없이 늘 보여 40% 여도 "World Class" 라고 뜬다). JSON 은 BOM 없이, 기존 들여쓰기(2칸) 그대로, 파일 끝에 키를 추가해도 된다.

## §4 끝내기
verify 를 포그라운드로 끝까지 돌려 exit 0 을 확인한다(PG 가 ECONNREFUSED 5432 면 멈추고 보고 — 코드를 바꿔 우회하지 마라). `REPORT_PGR66-STAFF.md`: 바뀐 파일과 줄 수, §0 구현 전 실패 이름, verify 단계별 결과(파일별 통과 수), 남은 막음 표(없으면 '없음'). 그다음 owns 파일과 PLAN.md 만 `git add` 하고 `git commit -m "PGR66-STAFF: 직원 직급·근무형태 v2 저장, 직원 목록 회사 헤더, OEE 문구 정리"`.

## 금지
- `src/hooks/staff-management/staffActions.ts:84-89`·`:113-118` 같은 레거시 `/api/hr/staff` 폴백을 직급·근무형태 저장에 남기거나 다른 이름으로 다시 만들기 금지(`grep -n "api/hr/staff" src/hooks/staff-management/staffActions.ts` 에서 changeRank·changeWorkType 함수 안 결과가 없어야 한다).
- employeesResource 의 updateSchema·editableStatuses·requireMfa 변경 금지(범용 PATCH 는 그대로 두고 새 profile 라우트만 연다).
- `src/app/[lang]/dashboard/viewer/page.tsx`·`StaffTable.tsx`·`StaffTableRow.tsx`·`staffManagement.ui.test.tsx` 수정 금지. 기존 단언 삭제·완화 금지. 옛 문구 키 삭제 금지.
- 서버에서 직급 '대표' 허용 금지(대표는 role 에서 나온다).
- owns 밖 파일 커밋 금지, 백그라운드 실행 금지, BOM 금지.
