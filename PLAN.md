---
intent: "PGR99-EVALCYCLE: 평가기간 마감이 v2 에서 실패한다 — evaluation-cycles 자원에 상태 전이가 없고 DB 기본 상태가 DRAFT 라 화면이 보내는 ACTIVE→CLOSED 전이가 거부되고, 화면은 그때마다 옛 Firestore API(/api/hr/mbo)로 폴백한다. 자원에 초기 상태·전이를 넣고 화면의 옛 폴백 3곳을 없앤다"
risk: medium
bundle: "§4 모바일 결재 배지(파일 2개)를 같은 v2 전환 묶음으로 함께 보낸다"
base: "830483de"
owns:
  - src/server/resources/domains/hr_approval_hr2.ts
  - src/components/staff/MboPeriodManagementSection.tsx
  - tests/pg/w4_h_staff_management.test.ts
  - src/components/staff/__tests__/staffManagement.ui.test.tsx
  - src/app/[lang]/mobile/dashboard/components/MobileErpGrid.tsx
  - src/app/[lang]/mobile/dashboard/__tests__/mobileDashboard.ui.test.tsx
  - REPORT_PGR99-EVALCYCLE.md
owns_source: "클로드 조사(Sonnet 인사·설정 공백 조사 3번 행을 클로드가 파일:줄로 재확인, rebuild/pgr35-all). 자원 정의 한 곳, 화면 한 곳, 그 둘을 각각 부르는 PG 시험·화면 시험 한 곳씩."
tests_checked:
  - "evaluation-cycles 를 참조하는 곳: src/hooks/hr/useHrEvaluations.ts:23(목록만 읽고 주기 상태를 안 씀), src/components/hr/__tests__/hrFixtures.ts:18(status 없는 가짜 행 — 화면 시험용이라 자원 정의 변경과 무관), src/server/modules/resourceModuleMap.ts·hrResourceTypes.ts(이름 매핑만), tests/pg/w4_h_staff_management.test.ts:72(생성·목록, 상태 단언 없음). 자원 정의 전체를 통째로 비교하는 시험은 grep 0건"
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.ui.config.mts src/components/staff src/components/hr src/app/[lang]/mobile && npx vitest run -c vitest.pg.config.mts tests/pg/w4_h_staff_management.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/firebase-ratchet.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && npm run check-i18n && npm run lint
attempt: 1
open:
  - none
---

# PGR99-EVALCYCLE — 평가기간 v2 상태 전이·옛 폴백 제거

## 확정 사실

- src/server/resources/domains/hr_approval_hr2.ts:74-83 `evaluationCyclesResource` 에 `initialStatus`·`transitions` 가 없다. 테이블 app.evaluation_cycle 의 status 는 기본 'DRAFT', check 제약 없음(db/migrations/0001_init.sql:2059).
- 자원 옵션 뜻(src/server/resources/types.ts:19-21): initialStatus = 생성 시 넣을 상태, transitions = 현재 상태 → 허용 다음 상태, editableStatuses 가 없으면 initialStatus 상태만 수정 가능.
- 화면 src/components/staff/MboPeriodManagementSection.tsx 는 `useApiClient` 의 apiFetch(src/lib/apiClient.ts:9, Supabase Bearer 를 이미 붙임)를 쓴다.
  - :38 목록 GET, 실패하면 :50 `/api/hr/mbo?type=PERIODS` 로 폴백.
  - :70 생성 POST, 실패하면 :75 `/api/hr/mbo` CREATE_PERIOD 로 폴백.
  - :98 `/api/v2/r/evaluation-cycles/${periodId}/transition` 에 `{ from: "ACTIVE", to: "CLOSED" }`, 실패하면 :103 `/api/hr/mbo` CLOSE_PERIOD 로 폴백.
- 전이 라우트는 src/app/api/v2/r/[resource]/[id]/transition/route.ts, 본문 `{ from, to }`(:21-22). PG 시험 호출 예: tests/pg/pgr3_0_items.test.ts:50-58.
- PG 시험 요청 도우미 `hrRequest(env, path, body?, options?)`(tests/pg/fixtures/w4_h_env.ts:12) 는 body 가 있으면 POST.

## 할 일

### §0 실패하는 시험 먼저

1. tests/pg/w4_h_staff_management.test.ts — 맨 위에 `import { POST as transitionResource } from '../../src/app/api/v2/r/[resource]/[id]/transition/route';` 추가. :72-93 시험 바로 아래에 'evaluation cycle 은 ACTIVE 로 생기고 CLOSED 로만 마감된다':
   - `createResource(hrRequest(env, 'r/evaluation-cycles', { name: '2026 하반기 MBO', starts_on: '2026-07-01', ends_on: '2026-12-31' }), { params: Promise.resolve({ resource: 'evaluation-cycles' }) })` → 201, `body.status === 'ACTIVE'`.
   - `transitionResource(hrRequest(env, \`r/evaluation-cycles/${id}/transition\`, { from: 'ACTIVE', to: 'CLOSED' }), { params: Promise.resolve({ resource: 'evaluation-cycles', id }) })` → 200, 응답 status `'CLOSED'`.
   - 같은 id 로 `{ from: 'CLOSED', to: 'ACTIVE' }` → 상태 코드가 200 이 아니다. 이어서 `env.admin.query('SELECT status FROM app.evaluation_cycle WHERE id = $1', [id])` 의 status 가 `'CLOSED'` 그대로.
2. src/components/staff/__tests__/staffManagement.ui.test.tsx — :123 시험('loads evaluation cycles via /api/v2/r/evaluation-cycles in MBO section')을 복사해 바로 아래에 'v2 평가기간 조회가 실패해도 옛 /api/hr/mbo 로 가지 않는다' 를 만든다. 이 시험에서만 fetchMock 이 `/api/v2/r/evaluation-cycles` 에 상태 500 을 돌려주게 하고(`mockImplementation` 을 이 시험 안에서 덮어쓴다), 로딩이 끝날 때까지 `waitFor` 로 기다린 뒤 `fetchMock.mock.calls.some(([u]) => String(u).includes('/api/hr/mbo'))` 가 `false`.
3. §1·§2 전에 두 시험이 실패하는 것을 확인하고 보고서에 적는다(1 은 status 가 'DRAFT' 라 실패, 2 는 폴백 호출 때문에 실패).

### §1 자원 정의 — hr_approval_hr2.ts:74-83

`cancellable: true,` 바로 위에 두 줄을 넣는다:
```ts
  initialStatus: 'ACTIVE',
  transitions: { ACTIVE: ['CLOSED'] },
```
다른 필드(name·table·createSchema·updateSchema·listColumns·filters·cancellable)는 그대로.

### §2 화면 폴백 제거 — MboPeriodManagementSection.tsx

- :49-52 의 `} else { const legacyRes = ...; if (legacyRes.ok) ... }` 블록을 지운다. 목록 GET 이 실패하면 이 파일에 이미 있는 문구로 `toast.error(t("오류가 발생했습니다."))` 를 부르고 periods 는 그대로 둔다(새 문구를 만들지 마라 — 번역 파일은 owns 밖이다).
- :74-79 의 `if (!res.ok) { res = await apiFetch("/api/hr/mbo", ...) }` 블록을 지운다. 그 아래 :80 의 `if (!res.ok) throw ...` 는 그대로.
- :102-107 의 `if (!res.ok) { res = await apiFetch("/api/hr/mbo", ...) }` 블록을 지운다. 그 아래 `if (!res.ok) throw ...` 는 그대로.
- `let res` 가 다시 대입되지 않으면 `const res` 로 바꾼다(lint).
- 바꾼 뒤 `grep -c "/api/hr/mbo" src/components/staff/MboPeriodManagementSection.tsx` 가 0.

### §4 모바일 결재 배지 — MobileErpGrid.tsx:18-33

확정 사실: :22 가 옛 Firestore 라우트 `/api/approval/docs?...pending=1` 를 인증 없이 부르고 :26-28 에서 내 차례 문서를 센다. v2 결재함 `GET /api/v2/engines/approval/inbox`(src/server/engines/approval/inbox.ts:8-47)는 내가 지금 처리할 단계만 `{ rows: [...] }` 로 돌려준다(본인 상신 제외). 분석 대시보드의 approvals.pending(src/server/analytics/dashboard.ts:34-40)은 회사 전체 건수라 배지에 쓰지 않는다.

1. 시험 먼저 — mobileDashboard.ui.test.tsx: beforeEach 의 fetchMock(:51) 안 `/api/v2/analytics/dashboard` 분기 바로 위에 `if (url.includes('/api/v2/engines/approval/inbox') && method === 'GET') return new Response(JSON.stringify({ rows: [{ id: 's1' }, { id: 's2' }, { id: 's3' }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });` 를 넣는다. 파일 끝에 시험 'v2 결재함 행 수가 결재 배지에 보이고 옛 결재 라우트는 부르지 않는다': `render(<MobileDashboardContent />)` → `await screen.findByText('3')` 가 있고, `fetchMock.mock.calls.some(([u]) => String(u).includes('/api/approval/docs'))` 가 `false`, inbox 로 간 호출의 `new Headers(init.headers).get('Authorization')` 가 truthy. §4-2 전에 실패를 확인해 보고서에 적는다.
2. MobileErpGrid.tsx:
   - :7 `import { canActOnCurrentStep } ...` 줄을 지우고 `import { v2Fetch } from '@/lib/v2/client';` 를 넣는다.
   - :19-32 를 다음으로 바꾼다(의존성 배열은 `[appUser?.company_code, appUser?.uid]`):
```ts
    if (!appUser?.company_code || !appUser?.uid) return;
    let alive = true;
    v2Fetch<{ rows?: unknown[] }>('/api/v2/engines/approval/inbox', { companyId: appUser.company_code })
      .then((data) => { if (alive) setPendingApprovalCount(Array.isArray(data?.rows) ? data.rows.length : 0); })
      .catch(() => { if (alive) setPendingApprovalCount(0); });
    return () => { alive = false; };
```
   - :20-21 의 month 계산은 지운다(더 이상 안 쓴다). 화면 부분(:100 이후)은 그대로.

### §3 보고서·커밋

REPORT_PGR99-EVALCYCLE.md 에 §0 실패 출력 요약, §2 grep 결과, verify 각 명령 결과(포그라운드). 바뀐 파일 전부와 보고서를 한 커밋으로 `git commit -m "PGR99-EVALCYCLE: 평가기간 v2 상태 전이, 옛 MBO 폴백 제거"`.

## 금지

- 옛 라우트 src/app/api/hr/mbo/** 와 그 시험을 지우거나 고치지 마라 — 정리는 사장님 확인 뒤 별도 계약이다(src/app/api/hr/mbo/route.ts:1).
- transitions 에 CLOSED→ACTIVE 같은 되돌리기 전이를 넣지 마라(src/server/resources/domains/hr_approval_hr2.ts:74).
- 화면에서 v2 실패를 숨기려고 빈 성공 처리(toast.success 등)를 하지 마라. 실패는 오류로 보여야 한다(src/components/staff/MboPeriodManagementSection.tsx:80).
- 기존 시험의 단언을 지우거나 느슨하게 바꾸지 마라. 새 케이스 추가만 허용한다(tests/pg/w4_h_staff_management.test.ts:72).
- 모바일 배지에 회사 전체 건수(approvals.pending)를 쓰지 마라 — 내 차례 건수여야 한다(src/server/analytics/dashboard.ts:34).
- 옛 라우트 src/app/api/approval/docs/** 를 고치거나 지우지 마라(src/app/api/approval/docs/route.ts:1).
- 마이그레이션 파일을 만들지 마라. 백그라운드 실행·push·배포 금지(PLAN.md:1).
