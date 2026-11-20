---
intent: "PGR138-DELEGATE: 대결 위임과 부서장 지정이 회원 id(member.id) 대신 로그인 사용자 id·직원 id 를 보내 서버 결재 판정과 맞지 않는 것을 고친다. 대결 위임은 서버가 위임자(delegator_id)를 요청자 회원 id 로 덮어써 남의 이름으로 위임을 만드는 위조도 막는다"
risk: medium
base: c7706f73
bundle: "대결 위임·부서장 두 화면을 한 계약에 묶었다 — 같은 원인(직원 id→회원 id)이고, 진행 중 PGR137 은 이 파일들을 금지 목록에 두어 겹치지 않는다"
owns:
  - src/server/resources/types.ts
  - src/app/api/v2/r/[resource]/route.ts
  - src/server/resources/domains/hr_approval_appr.ts
  - src/hooks/approval/useProxyDelegations.ts
  - src/components/approval/ProxyDelegationModal.tsx
  - src/components/staff/departments/DepartmentFormModal.tsx
  - src/components/staff/DepartmentManagementSection.tsx
  - src/components/approval/__tests__/w4ApprovalDelegations.ui.test.tsx
  - src/components/staff/__tests__/pgr138_departmentHead.ui.test.tsx
  - tests/pg/pgr138_delegation_self.test.ts
  - REPORT.md
owns_source: "클로드 확인(c7706f73, 11-20). 서버 결재 대결 판정 src/server/engines/approval/delegation.ts:23~31 은 approval_delegation.delegator_id·delegate_id 를 회원 id 로 비교한다(inbox.ts:22 도 같다). 테이블 db/migrations/0001_init.sql:2353~2362 는 두 열에 외래키가 없어 아무 uuid 나 저장된다. 서버 자원 src/server/resources/domains/hr_approval_appr.ts:128~150 은 delegator_id 를 클라이언트 값 그대로 받는다. 공통 생성 라우트 src/app/api/v2/r/[resource]/route.ts:145~149 는 beforeInsert(row) 만 있고 ctx 가 없다. 클라이언트 src/hooks/approval/useProxyDelegations.ts:104 는 위임자로 appUser.uid(로그인 사용자 id, fromMeProfile.ts:16)를, src/components/approval/ProxyDelegationModal.tsx:42·47·48 은 대리인으로 staff.uid(직원 id, src/hooks/useStaffManagement.ts:79)를 보낸다. 직원 목록은 회원 id 를 member_id 로 이미 갖고 있다(useStaffManagement.ts:92, src/hooks/staff-management/types.ts:19). appUser.member_id 는 회원 id 다(src/contexts/auth/types.ts:41). 부서장: src/components/staff/departments/DepartmentFormModal.tsx:88 option value 가 member.uid(직원 id)이고 useDepartmentActions.ts:49·80 이 그 값을 head_member_id 로 보낸다(서버 approval/helpers.ts:77~78 이 결재자 회원 id 로 씀). 화면 이름 표시 DepartmentManagementSection.tsx:90~94 getStaffName 은 staff.uid 로만 찾고, 부서장(head_member_id=회원 id)과 담당 임원(executive_uid=직원 id, 서버 저장 안 됨, DepartmentList.tsx:65·66)이 같은 함수를 쓴다"
tests_checked:
  - "src/components/approval/__tests__/w4ApprovalDelegations.ui.test.tsx:8~13 mockAppUser·:27~29 mockStaff 에 member_id 가 없다 — §1-2 에서 넣는다(기존 단언은 그대로)"
  - "src/components/staff/__tests__/dept_row_version.ui.test.tsx:38 은 headUid '' → head_member_id null 을 본다 — useDepartmentActions.ts 를 고치지 않으므로 그대로 통과해야 한다"
  - "src/components/staff/__tests__/staffManagement.ui.test.tsx:145~177 은 부서 삭제만 본다 — 그대로 통과해야 한다"
  - "공통 생성 라우트를 쓰는 pg 시험 tests/pg/pgr124_patch_row_version_string.test.ts·tests/pg/pgr106_member_access.test.ts, 위임 판정 tests/pg/w4_a_delegation.test.ts·tests/pg/pgr7_approval_flow.test.ts, 자원 등록 검사 tests/pg/pgr3_0_registry.test.ts·tests/pg/pgr3_7_registry.test.ts·tests/pg/pgr3_8_registry.test.ts — 전부 verify 에 넣었다"
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr138_delegation_self.test.ts tests/pg/w4_a_delegation.test.ts tests/pg/pgr7_approval_flow.test.ts tests/pg/pgr124_patch_row_version_string.test.ts tests/pg/pgr106_member_access.test.ts tests/pg/pgr3_0_registry.test.ts tests/pg/pgr3_7_registry.test.ts tests/pg/pgr3_8_registry.test.ts && npx vitest run -c vitest.ui.config.mts src/components/approval/__tests__/w4ApprovalDelegations.ui.test.tsx src/components/staff/__tests__ && node scripts/harness/line-guard.mjs && node scripts/harness/firebase-ratchet.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/error-leak-guard.mjs && npm run lint
attempt: 1
prior_failure:
  - none
open:
  - none
---

# PGR138-DELEGATE — 대결 위임·부서장을 회원 id 로

## 할 일

### §1 실패하는 시험 먼저 (세 파일)

#### §1-1 새 파일 `tests/pg/pgr138_delegation_self.test.ts` — 아래 그대로

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import { initTestDb, cleanupTestDb, createTestToken, makeReq, adminConfig, TestEnv } from './fixtures/pgr3_0_fixture';
import { POST as createResource } from '../../src/app/api/v2/r/[resource]/route';

// PGR138: 대결 위임의 위임자는 요청자 본인(회원 id)이다. 서버 판정(delegation.ts)이 회원 id 로 비교하므로
// 클라이언트가 로그인 사용자 id 나 남의 회원 id 를 보내도 서버가 요청자 회원 id 로 덮어쓴다.
describe('PGR138 대결 위임 위임자는 서버가 정한다', () => {
  let env: TestEnv;
  let token: string;
  let db: Client;
  const create = (delegator_id: string, delegate_id: string) =>
    createResource(
      makeReq({
        method: 'POST', url: '/api/v2/r/approval-delegations', token, companyId: env.seed.companyAId,
        body: {
          delegator_id, delegate_id,
          starts_at: '2026-11-20T00:00:00.000Z', ends_at: '2026-11-27T23:59:59.999Z',
          resource_filter: { reason: '출장' },
        },
      }),
      { params: Promise.resolve({ resource: 'approval-delegations' }) }
    );
  const stored = async (id: string) =>
    (await db.query('SELECT delegator_id, delegate_id FROM app.approval_delegation WHERE id = $1', [id])).rows[0];

  beforeAll(async () => {
    env = await initTestDb('pgr138_dlg');
    token = await createTestToken(env.seed.userAId);
    db = new Client({ ...adminConfig, database: env.testDbName });
    await db.connect();
  }, 120_000);
  afterAll(async () => {
    await db?.end().catch(() => {});
    await cleanupTestDb(env?.testDbName);
  });

  it('1. 로그인 사용자 id 를 위임자로 보내도 요청자 회원 id 로 저장된다', async () => {
    const res = await create(env.seed.userAId, env.seed.memberNoPermId);
    expect(res.status).toBe(201);
    const row = await stored((await res.json()).id);
    expect(row.delegator_id).toBe(env.seed.memberAId);
  });

  it('2. 남의 회원 id 를 위임자로 보내도 요청자 회원 id 로 저장된다(위조 차단)', async () => {
    const res = await create(env.seed.memberNoPermId, env.seed.memberAId);
    expect(res.status).toBe(201);
    const row = await stored((await res.json()).id);
    expect(row.delegator_id).toBe(env.seed.memberAId);
  });

  it('3. 대리인(delegate_id)은 보낸 값 그대로 저장된다', async () => {
    const res = await create(env.seed.memberAId, env.seed.memberNoPermId);
    expect(res.status).toBe(201);
    const row = await stored((await res.json()).id);
    expect(row.delegate_id).toBe(env.seed.memberNoPermId);
  });
});
```

먼저 이 시험만 돌린다. 1·2번이 `delegator_id` 값 차이로 실패하고 3번은 통과해야 한다. 1·2·3번 중 하나라도 201 이 아니면(403·400·500) 코드를 고치지 말고 그 상태 코드와 응답 본문을 REPORT.md 에 적고 멈춘다.

#### §1-2 `src/components/approval/__tests__/w4ApprovalDelegations.ui.test.tsx` — 목에 회원 id 넣고 시험 2개 추가

- `:8~13` mockAppUser 에 `member_id: '33333333-3333-4333-8333-333333333333',` 한 줄을 `uid` 줄 바로 아래에 넣는다.
- `:28` mockStaff 첫 항목에 `member_id: '44444444-4444-4444-8444-444444444444',` 를 `uid` 바로 뒤에 넣는다. 그리고 그 아래에 회원 id 가 없는 둘째 항목을 넣는다:
  `{ uid: '55555555-5555-4555-8555-555555555555', user_name: '회원없는 직원', rank: '사원', branch: '본사', is_approved: true, member_id: null },`
- `:44` activeRow 의 `delegator_id` 를 `'33333333-3333-4333-8333-333333333333'`, `:45` `delegate_id` 를 `'44444444-4444-4444-8444-444444444444'` 로 바꾼다(서버가 돌려주는 값은 회원 id 다).
- 기존 `it(...)` 3개의 단언은 한 글자도 바꾸지 않는다.
- 마지막 `it(...)`(:156~179) 뒤, `describe` 를 닫는 `});` 앞에 아래 두 시험을 넣는다:

```tsx
  it('PGR138: 위임자를 지정하지 않으면 로그인 회원 id 를 delegator_id 로 보낸다', async () => {
    const { result } = renderHook(() => useProxyDelegations());
    await act(async () => {
      await result.current.createDelegation({
        proxy_uid: '44444444-4444-4444-8444-444444444444',
        start_date: '2026-11-10',
        end_date: '2026-11-17',
      });
    });
    const post = fetchMock.mock.calls.find(([, init]) => (init?.method || '').toUpperCase() === 'POST');
    const body = JSON.parse(String(post?.[1]?.body || '{}'));
    expect(body.delegator_id).toBe('33333333-3333-4333-8333-333333333333');
    expect(body.delegate_id).toBe('44444444-4444-4444-8444-444444444444');
  });

  it('PGR138: 모달은 대리인의 회원 id 를 보내고 회원 id 없는 직원은 후보에서 뺀다', async () => {
    render(<ProxyDelegationModal isOpen={true} onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByText('대리인 동료')).toBeDefined());
    const select = screen.getByRole('combobox') as HTMLSelectElement;
    const values = Array.from(select.options).map((o) => o.value);
    expect(values).toEqual(['44444444-4444-4444-8444-444444444444']);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '위임 등록' }));
    });
    await waitFor(() => {
      const post = fetchMock.mock.calls.find(([, init]) => (init?.method || '').toUpperCase() === 'POST');
      expect(post).toBeDefined();
      const body = JSON.parse(String(post?.[1]?.body || '{}'));
      expect(body.delegate_id).toBe('44444444-4444-4444-8444-444444444444');
      expect(body.delegator_id).toBe('33333333-3333-4333-8333-333333333333');
    });
  });
```

#### §1-3 새 파일 `src/components/staff/__tests__/pgr138_departmentHead.ui.test.tsx` — 아래 그대로

```tsx
// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { DepartmentFormModal } from '@/components/staff/departments/DepartmentFormModal';

afterEach(() => cleanup());

const staff = [
  { uid: 'emp-1', member_id: 'mem-1', user_name: '김부장', email: 'a@x.test', role: 'staff', rank: '부장', branch: '본사' },
  { uid: 'emp-2', member_id: null, user_name: '박사원', email: 'b@x.test', role: 'user', rank: '사원', branch: '본사' },
] as any[];

const renderForm = () =>
  render(
    <DepartmentFormModal
      appUser={{ role: 'master', branch: '본사' }}
      companyBranches={['본사']}
      department={null}
      formValues={{ branch: '본사', deptName: '', headUid: '', executiveUid: '', allowedModules: [] }}
      isBranchManager={false}
      isSubmitting={false}
      mode="create"
      onChange={vi.fn()}
      onClose={vi.fn()}
      onSubmit={vi.fn()}
      onToggleModule={vi.fn()}
      staff={staff}
      t={(k: string) => k}
    />
  );

describe('PGR138 부서장 선택값은 회원 id', () => {
  it('부서장 select 값은 회원 id 이고 회원 id 없는 직원은 빠진다', () => {
    renderForm();
    const head = document.getElementById('department-head-select') as HTMLSelectElement;
    expect(Array.from(head.options).map((o) => o.value)).toEqual(['', 'mem-1']);
  });

  it('담당 임원 select 는 지금처럼 직원 id 를 쓴다(저장 안 되는 표시용)', () => {
    renderForm();
    const exec = document.getElementById('department-executive-select') as HTMLSelectElement;
    expect(Array.from(exec.options).map((o) => o.value)).toEqual(['', 'emp-1', 'emp-2']);
  });
});
```

§1 의 세 파일을 돌려 새 시험이 실패하는 것을 확인한 뒤 §2~§3 으로 간다.

### §2 서버 — 위임자를 요청자 회원 id 로 덮어쓰기

- `src/server/resources/types.ts` — `beforeInsert?:` 필드(:25~27) 바로 아래에 한 줄 추가:
  `  selfMemberColumn?: string; // 범용 생성 때 이 열을 요청자 회원 id(ctx.memberId)로 덮어씀(PGR138)`
- `src/app/api/v2/r/[resource]/route.ts:147~149` — POST 처리 함수 안 `if (def.beforeInsert) { ... }` 블록 바로 아래에 추가:

```ts
      if (def.selfMemberColumn) {
        data[def.selfMemberColumn] = ctx.memberId;
      }
```

- `src/server/resources/domains/hr_approval_appr.ts:138~150` approvalDelegationsResource — `cancellable: true,` 줄 바로 위에 `  selfMemberColumn: 'delegator_id',` 한 줄을 넣는다. createSchema(:128~136)는 그대로 둔다(delegator_id 필수 유지).

### §3 클라이언트 — 회원 id 로 보내고 찾기

- `src/hooks/approval/useProxyDelegations.ts:104` — `appUser?.uid` 를 `appUser?.member_id` 로 바꾼다:
  `const delegatorId = payload.delegator_id || payload.delegator_uid || appUser?.member_id || '';`
- `src/components/approval/ProxyDelegationModal.tsx`
  - `:24~25` candidates 를 아래로 바꾼다:
    ```tsx
    () => staff.filter((s) => Boolean(s.member_id) && s.member_id !== appUser?.member_id && s.is_approved !== false),
    [staff, appUser?.member_id]
    ```
  - `:42` `candidates[0]?.uid` → `candidates[0]?.member_id`
  - `:44` `c.uid === targetUid` → `c.member_id === targetUid`
  - `:78` `candidates[0]?.uid ?? ''` → `candidates[0]?.member_id ?? ''`
  - `:83` `<option key={c.uid} value={c.uid}>` → `<option key={c.uid} value={c.member_id ?? ''}>`
  - `:144` `s.uid === (del.proxy_uid || del.delegate_id)` → `s.member_id === (del.proxy_uid || del.delegate_id)`
  - `:43` 의 `if (!targetUid) return;` 와 :47·:48 의 `proxy_uid: targetUid, delegate_id: targetUid,` 는 그대로 둔다(targetUid 가 이제 회원 id 다).
- `src/components/staff/departments/DepartmentFormModal.tsx:88` — 부서장 select 만 바꾼다:
  `{availableStaff.filter(member => Boolean(member.member_id)).map(member => <option key={member.uid} value={member.member_id ?? ''}>{member.user_name} ({member.rank || '사원'})</option>)}`
  `:95` 담당 임원 select 는 그대로 둔다.
- `src/components/staff/DepartmentManagementSection.tsx:92` — getStaffName 이 부서장(회원 id)과 담당 임원(직원 id)을 둘 다 찾도록:
  `const member = staff.find(item => item.uid === uid || item.member_id === uid)`

§1 시험이 모두 통과하고 verify 의 나머지 시험이 그대로 통과하는지 확인한다.

### §4 커밋·보고서

- 커밋 1개: owns 의 소스·시험 파일 10개를 `git add` 한 뒤 아래 줄로 커밋한다(REPORT.md 는 빼고).

git commit -m "PGR138-DELEGATE: 대결 위임·부서장을 회원 id 로, 위임자는 서버가 정함"

- `REPORT.md`: §1 을 고치기 전에 돌린 실패 결과(실패한 시험 이름), 고친 뒤 verify 출력 마지막 30줄. REPORT.md 는 커밋하지 않는다.

## 허용

- §1 새 시험 2개 파일 만들기와 w4ApprovalDelegations.ui.test.tsx 의 목 값 변경·시험 2개 추가, §2·§3 에 적은 줄 변경, §4 커밋 1개와 REPORT.md 작성.

## 금지

- src/server/engines/approval/delegation.ts:23 과 src/server/engines/approval/inbox.ts:22 의 판정 쿼리를 바꾸지 마라(판정은 맞고, 저장 값이 틀렸다).
- src/components/staff/departments/useDepartmentActions.ts:49 와 src/components/staff/departments/useDepartments.ts:36 은 고치지 마라(선택값이 회원 id 가 되면 그대로 맞다).
- src/components/staff/departments/DepartmentFormModal.tsx:95 담당 임원 select 와 src/components/staff/departments/DepartmentList.tsx:66 은 바꾸지 마라.
- src/server/resources/domains/hr_approval_appr.ts:128 createSchema 에서 delegator_id 를 빼거나 optional 로 바꾸지 마라.
- src/app/api/v2/r/[resource]/route.ts:145 의 beforeInsert 시그니처를 바꾸지 마라(다른 자원 master.ts:43 등이 쓴다). selfMemberColumn 이 없는 자원의 동작은 그대로여야 한다.
- 기존 시험 단언 삭제·완화·skip 금지, 시험 시간 제한 변경 금지. w4ApprovalDelegations.ui.test.tsx 기존 시험 3개의 expect 줄은 바꾸지 마라.
- src/hooks/approval/useApprovalFormData.ts:74 와 PGR137 이 만지는 파일(src/hooks/approval-dashboard/filterUtils.ts:11 등)은 건드리지 마라.
- `--no-verify` 금지, 백그라운드 실행 금지.
