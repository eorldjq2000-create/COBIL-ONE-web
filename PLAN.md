---
intent: "PGR142-DELEGOWN: 결재 대결 위임을 남이 수정·취소하지 못하게 한다. PGR138 은 생성 때 위임자(delegator_id)를 요청자 회원 id 로 고정했지만, 일반 리소스 PATCH(src/app/api/v2/r/[resource]/[id]/route.ts)와 취소(src/app/api/v2/r/[resource]/[id]/cancel/route.ts)는 행 소유자를 보지 않아 같은 회사에서 update·cancel 권한만 있으면 남의 위임 기간을 늘리거나 취소할 수 있다"
risk: medium
base: 9ef9720d
bundle: "보안 구멍 1건 전용 — 일반 리소스 라우트 2개와 시험 1개, ECO·반품 계약과 owns 가 겹치지 않아 따로 돈다"
owns:
  - src/app/api/v2/r/[resource]/[id]/route.ts
  - src/app/api/v2/r/[resource]/[id]/cancel/route.ts
  - tests/pg/pgr138_delegation_self.test.ts
  - REPORT.md
owns_source: "클로드 확인(9ef9720d, 11-20). selfMemberColumn 사용처는 src/app/api/v2/r/[resource]/route.ts:150-152(POST 덮어쓰기)와 정의 src/server/resources/types.ts:28, 설정 src/server/resources/domains/hr_approval_appr.ts:149(approval-delegations 하나뿐). PATCH 는 [id]/route.ts:113-120 에서 currentRow 를 읽은 뒤 editableStatuses·row_version 만 본다. 취소는 cancel/route.ts:65-69 에서 buildCancel(src/server/resources/sql.ts:126-135, WHERE id 와 cancelled_at IS NULL 뿐)을 바로 실행한다. DELETE 핸들러는 없다. 직원 접근 정지 때의 일괄 취소(src/server/members/access.ts:37-43)는 라우트를 거치지 않아 영향 없다. 남의 위임을 관리자가 취소하는 업무 요구는 코드·docs 에 없다"
tests_checked:
  - "selfMemberColumn 을 가진 리소스는 approval-delegations 하나라 다른 리소스의 PATCH·취소 동작은 바뀌지 않는다. src/components/approval/__tests__/w4ApprovalDelegations.ui.test.tsx 는 fetch 를 목으로 바꿔 서버 판정과 무관. tests/pg/pgr106_member_access.test.ts 는 access.ts 직접 취소라 무관"
verify: npx vitest run -c vitest.pg.config.mts tests/pg/pgr138_delegation_self.test.ts tests/pg/w4_a_delegation.test.ts && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && npm run lint
attempt: 1
prior_failure:
  - none
open:
  - none
---

# PGR142-DELEGOWN — 대결 위임 수정·취소는 위임자 본인만

## 할 일

### §1 실패하는 시험 먼저 — `tests/pg/pgr138_delegation_self.test.ts`

- 파일 위 import 에 두 줄 추가(기존 `import { POST as createResource } ...` 줄 바로 뒤):
```ts
import { PATCH as patchResource } from '../../src/app/api/v2/r/[resource]/[id]/route';
import { POST as cancelResource } from '../../src/app/api/v2/r/[resource]/[id]/cancel/route';
```
- 둘째 줄 `import { Client } from 'pg';` 바로 뒤에 `import crypto from 'node:crypto';` 를 넣는다(이 파일에는 아직 crypto import 가 없다).
- 기존 describe('PGR138 대결 위임 위임자는 서버가 정한다') 블록은 한 글자도 바꾸지 않는다. 그 블록이 끝난 `});` 뒤에 새 describe 를 통째로 붙인다:

```ts
// PGR142: 위임 수정·취소는 위임자 본인만. 같은 권한을 가진 다른 직원은 403 NOT_OWNER.
describe('PGR142 대결 위임 수정·취소는 위임자 본인만', () => {
  let env: TestEnv;
  let ownerToken: string;
  let otherToken: string;
  let otherMemberId: string;
  let db: Client;
  const base = (token: string) => ({ token, companyId: env.seed.companyAId });
  const create = (token: string) =>
    createResource(
      makeReq({
        method: 'POST', url: '/api/v2/r/approval-delegations', ...base(token),
        body: {
          delegator_id: env.seed.memberAId, delegate_id: env.seed.memberNoPermId,
          starts_at: '2026-11-20T00:00:00.000Z', ends_at: '2026-11-27T23:59:59.999Z',
          resource_filter: { reason: '출장' },
        },
      }),
      { params: Promise.resolve({ resource: 'approval-delegations' }) }
    );
  const row = async (id: string) =>
    (await db.query('SELECT delegator_id, ends_at, row_version, cancelled_at FROM app.approval_delegation WHERE id = $1', [id])).rows[0];
  const patch = (token: string, id: string, row_version: number) =>
    patchResource(
      makeReq({
        method: 'PATCH', url: `/api/v2/r/approval-delegations/${id}`, ...base(token),
        body: { ends_at: '2026-12-31T23:59:59.999Z', row_version },
      }),
      { params: Promise.resolve({ resource: 'approval-delegations', id }) }
    );
  const cancel = (token: string, id: string) =>
    cancelResource(
      makeReq({
        method: 'POST', url: `/api/v2/r/approval-delegations/${id}/cancel`, ...base(token),
        body: { reason: '시험 취소' },
      }),
      { params: Promise.resolve({ resource: 'approval-delegations', id }) }
    );

  beforeAll(async () => {
    env = await initTestDb('pgr142_dlg');
    ownerToken = await createTestToken(env.seed.userAId);
    db = new Client({ ...adminConfig, database: env.testDbName });
    await db.connect();
    // 같은 회사, 위임 create·update·cancel 권한을 가진 다른 직원
    const otherAuthId = crypto.randomUUID();
    otherMemberId = crypto.randomUUID();
    await db.query(
      `INSERT INTO app.member (id, company_id, auth_user_id, display_name, status) VALUES ($1, $2, $3, '다른직원', 'ACTIVE')`,
      [otherMemberId, env.seed.companyAId, otherAuthId]
    );
    await db.query(
      `INSERT INTO app.membership (id, company_id, member_id, status, valid_from) VALUES ($1, $2, $3, 'ACTIVE', CURRENT_DATE)`,
      [crypto.randomUUID(), env.seed.companyAId, otherMemberId]
    );
    for (const act of ['create', 'read', 'update', 'cancel']) {
      await db.query(
        `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
         VALUES ($1, $2, $3, $4, 'approval_delegation', 'COMPANY', clock_timestamp() - interval '1 hour')`,
        [crypto.randomUUID(), env.seed.companyAId, otherMemberId, act]
      );
    }
    otherToken = await createTestToken(otherAuthId);
  }, 120_000);
  afterAll(async () => {
    await db?.end().catch(() => {});
    await cleanupTestDb(env?.testDbName);
  });

  it('1. 다른 직원도 권한이 있어 자기 위임은 만들 수 있다(권한 준비 확인)', async () => {
    const res = await create(otherToken);
    expect(res.status).toBe(201);
    expect((await row((await res.json()).id)).delegator_id).toBe(otherMemberId);
  });

  it('2. 다른 직원이 남의 위임 기간을 바꾸면 403 NOT_OWNER 이고 행은 그대로다', async () => {
    const id = (await (await create(ownerToken)).json()).id;
    const before = await row(id);
    const res = await patch(otherToken, id, Number(before.row_version));
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe('NOT_OWNER');
    const after = await row(id);
    expect(String(after.ends_at)).toBe(String(before.ends_at));
    expect(Number(after.row_version)).toBe(Number(before.row_version));
  });

  it('3. 다른 직원이 남의 위임을 취소하면 403 NOT_OWNER 이고 취소되지 않는다', async () => {
    const id = (await (await create(ownerToken)).json()).id;
    const res = await cancel(otherToken, id);
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe('NOT_OWNER');
    expect((await row(id)).cancelled_at).toBeNull();
  });

  it('4. 위임자 본인은 기간을 바꾸고 취소할 수 있다', async () => {
    const id = (await (await create(ownerToken)).json()).id;
    const before = await row(id);
    const patched = await patch(ownerToken, id, Number(before.row_version));
    expect(patched.status).toBe(200);
    const cancelled = await cancel(ownerToken, id);
    expect(cancelled.status).toBe(200);
    expect((await row(id)).cancelled_at).not.toBeNull();
  });
});
```

- 오류 응답 본문은 `src/server/http/errors.ts:13-22` formatErrorResponse 대로 `{ error: { code, message } }` 이다. 시험 2·3 은 `.error.code` 로 읽는다.
- 이 상태로 verify 의 첫 vitest 를 돌려 시험 2·3 이 실패(지금은 200)하는지 먼저 본다.

### §2 PATCH 소유자 확인 — `src/app/api/v2/r/[resource]/[id]/route.ts`

PATCH handler 안, `const currentRow = checkRes.rows[0];` 줄(:120) 바로 뒤에 넣는다:

```ts
      if (def.selfMemberColumn && currentRow[def.selfMemberColumn] !== ctx.memberId) {
        throw new HttpError(403, 'NOT_OWNER', '본인이 만든 항목만 바꿀 수 있습니다');
      }
```
GET 핸들러는 바꾸지 않는다(조회 범위는 이 계약 밖).

### §3 취소 소유자 확인 — `src/app/api/v2/r/[resource]/[id]/cancel/route.ts`

handler 안, `const { text } = buildCancel(def);` 줄 바로 앞에 넣는다:

```ts
      if (def.selfMemberColumn) {
        const ownerRes = await ctx.client.query(
          `SELECT ${quoteIdent(def.selfMemberColumn)} AS owner FROM app.${quoteIdent(def.table)} WHERE "id" = $1`,
          [id]
        );
        if (ownerRes.rows.length > 0 && ownerRes.rows[0].owner !== ctx.memberId) {
          throw new HttpError(403, 'NOT_OWNER', '본인이 만든 항목만 취소할 수 있습니다');
        }
      }
```
행이 없으면 그대로 내려가 기존 404 처리(:76-78)를 탄다. quoteIdent·HttpError 는 이미 import 돼 있다(:3, :5).

### §4 커밋·보고서

git commit -m "PGR142-DELEGOWN: 대결 위임 수정·취소는 위임자 본인만"

- `git add` 는 owns 의 코드·시험 파일 3개만. REPORT.md 에 verify 출력 마지막 30줄. REPORT.md 는 커밋하지 않는다.

## 허용

- §1~§4 의 변경과 커밋 1개, REPORT.md 작성.

## 금지

- src/app/api/v2/r/[resource]/route.ts:150 의 POST 덮어쓰기와 src/server/resources/domains/hr_approval_appr.ts:149 를 바꾸지 마라.
- 기존 describe('PGR138 ...') 의 시험 1·2·3 과 그 단언을 바꾸거나 지우지 마라. skip·todo 금지, 시간 제한(120_000) 변경 금지.
- src/server/resources/sql.ts:126 buildCancel 의 SQL 을 바꾸지 마라(다른 리소스 공용).
- 관리자 예외를 넣지 마라(요구 문서 없음, 직원 정지 일괄 취소는 src/server/members/access.ts:37 이 따로 한다).
- `--no-verify` 금지, 백그라운드 실행 금지.
