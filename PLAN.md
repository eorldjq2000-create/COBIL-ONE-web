---
intent: "PGR162-LVFIX2: PGR158-FIX1 이 옮긴 reverseApprovedLeave 의 근태 잠금을 함수 맨 앞(신청 행 FOR UPDATE 앞)으로 되돌린다 — leave_request 의 UPDATE 는 문장 트리거가 근태 잠금을 행 잠금보다 먼저 잡으므로(0015_attendance.sql:18-26·37-44) 취소가 행을 먼저 잠그면 같은 행을 고치는 다른 쓰기와 순서가 거꾸로가 되어 교착이 난다. FIX1 의 전제(승인은 행 먼저)는 틀렸다"
risk: medium
bundle: "G1 보정의 보정 — lane/pgr159-lvg2(G1·FIX1·G2 포함) 병합 전에 고쳐야 해서 다른 계약에 묶을 수 없다. 한 줄 이동과 잠금 순서 시험 1개"
owns:
  - src/server/hr/leave/requestRules.ts
  - tests/pg/pg_leave_cancel_lock_order.test.ts
  - REPORT_PGR162-LVFIX2.md
owns_source: "클로드 확인(A:/lanes/pgr159-lvg2 4899dd9a, 11-21). requestRules.ts 는 114줄. reverseApprovedLeave 는 :95 에서 시작, :96 이 readLeaveRequest 호출 줄(이 함수 :18-23 은 신청 행을 FOR UPDATE 로 읽는다), :104 가 USE 행이 없으면 돌아가는 줄, :105 가 lockAttendance 호출 줄, :106 이 assertOpen 호출 줄이다. 0015_attendance.sql:18 주석은 원천·마감 쓰기가 행 잠금 전에 같은 잠금을 잡는다고 적고, :20-26 문장 트리거가 요청 문맥 회사의 근태 잠금을 잡으며, :37-44 가 leave_request 에 BEFORE 문장·행 트리거를 단다. 그래서 범용 전이(transition/route.ts 의 UPDATE)는 근태 잠금 다음 행 잠금 순서다. SELECT FOR UPDATE 는 트리거를 타지 않으므로 지금 순서(행 먼저)는 이와 거꾸로다. 범용 취소 src/app/api/v2/r/[resource]/[id]/cancel/route.ts:64-74 는 beforeCancel 앞에서 행을 잠그지 않는다. G2 본인 철회 src/app/api/v2/hr/me/leave-requests/[id]/cancel/route.ts 는 이미 lockAttendance 다음 FOR UPDATE 순서다(맞음, 고치지 않음). lockAttendance 정의 src/server/hr/w4/schema.ts:52-54. 시험 준비물: createLeaveEnv·seedLeaveEmployee·seedSetting·seedStatutoryPolicies tests/pg/fixtures/pg_leave_accrual_fixture.ts, env.name·env.admin tests/pg/fixtures/pgr5_attendance_fixture.ts:8-40, adminConfig tests/pg/fixtures/pgr3_0_fixture.ts, hrRequest tests/pg/fixtures/w4_h_env.ts. 피어 연결과 NOWAIT 선례 tests/pg/pgr2f_fixes.test.ts:140-169. 기존 취소 시험 tests/pg/pg_leave_request_rules.test.ts:151-199 는 잠금 위치만 옮기므로 단언 그대로 통과해야 한다."
tests_checked:
  - "tests/pg/pg_leave_request_rules.test.ts — 승인 휴가 취소 역분개·취소 거부 시험이 reverseApprovedLeave 를 탄다. 고치지 않는다(verify 에 넣음)"
  - "tests/pg/pg_leave_self_requests.test.ts — G2 본인 철회. 고치지 않는다(verify 에 넣음)"
verify: npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_cancel_lock_order.test.ts tests/pg/pg_leave_request_rules.test.ts tests/pg/pg_leave_self_requests.test.ts tests/pg/pgr3_7_hr_flow.test.ts tests/pg/pgr119_cancel_status_guard.test.ts tests/pg/w4_h_attendance_leave.test.ts && npx vitest run src/server/resources/domains/hr_approval_hr2.hooks.test.ts && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && npm run lint
attempt: 1
prior_failure:
  - "PGR158-FIX1 은 승인이 행 먼저 잠근다고 잘못 보고 취소의 근태 잠금을 행 잠금 뒤로 옮겼다 — 이번에 원래 자리(맨 앞)로 되돌린다"
open:
  - none
---

# PGR162-LVFIX2 — 승인 휴가 취소는 근태 잠금을 먼저

## 할 일

### §1 실패하는 시험 먼저 — tests/pg/pg_leave_cancel_lock_order.test.ts (새 파일)
아래 내용 그대로 만든다. 지금 순서에서는 취소가 신청 행을 먼저 잠그므로 NOWAIT 줄이 55P03 으로 빨갛다. 한 번 돌려 실패를 확인하고 REPORT 에 실패 줄을 적는다.

```ts
import crypto from 'node:crypto';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as cancelResource } from '../../src/app/api/v2/r/[resource]/[id]/cancel/route';
import { POST as transitionResource } from '../../src/app/api/v2/r/[resource]/[id]/transition/route';
import { LEAVE_ACCRUAL_KEY } from '../../src/server/hr/leave/settings';
import { initDefaultResources } from '../../src/server/resources';
import {
  createLeaveEnv, destroyLeaveEnv, seedLeaveEmployee, seedSetting, seedStatutoryPolicies, type LeaveEnv,
} from './fixtures/pg_leave_accrual_fixture';
import { adminConfig } from './fixtures/pgr3_0_fixture';
import { hrRequest } from './fixtures/w4_h_env';

const LOCK_SQL = "SELECT pg_advisory_xact_lock(hashtextextended('attendance:' || $1::uuid::text, 0))";
const WAITING_SQL = `SELECT count(*)::int AS n FROM pg_locks WHERE locktype = 'advisory' AND NOT granted
  AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`;

describe('PGR162 승인 휴가 취소는 근태 잠금을 행 잠금보다 먼저 잡는다', () => {
  let env: LeaveEnv;
  let monthly: string;

  beforeAll(async () => {
    initDefaultResources();
    env = await createLeaveEnv();
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE' }, '2020-01-01T00:00:00Z');
    monthly = (await seedStatutoryPolicies(env)).monthly;
  });
  afterAll(async () => { await destroyLeaveEnv(env); });

  it('근태 잠금을 남이 쥔 동안 취소는 신청 행을 잠그지 않고 기다리고, 풀리면 200·역분개 1행', async () => {
    const emp = await seedLeaveEmployee(env, { hiredOn: '2025-03-15' });
    const id = (await env.admin.query(`INSERT INTO app.leave_request
      (company_id, branch_id, document_no, employee_id, leave_policy_id, starts_on, ends_on, units, status)
      VALUES ($1, $2, $3, $4, $5, '2025-07-10', '2025-07-10', '8', 'SUBMITTED') RETURNING id`,
    [env.seed.companyAId, env.seed.branchAId, `LR-${crypto.randomUUID()}`, emp, monthly])).rows[0].id as string;
    const approve = await transitionResource(hrRequest(env, `r/leave-requests/${id}/transition`, { from: 'SUBMITTED', to: 'APPROVED' }),
      { params: Promise.resolve({ resource: 'leave-requests', id }) });
    expect(approve.status).toBe(200);
    const peer = new Client({ ...adminConfig, database: env.name });
    await peer.connect();
    try {
      await peer.query('BEGIN');
      await peer.query(LOCK_SQL, [env.seed.companyAId]);
      const pending = cancelResource(hrRequest(env, `r/leave-requests/${id}/cancel`, { reason: '잠금 순서' }),
        { params: Promise.resolve({ resource: 'leave-requests', id }) });
      let waiting = 0;
      for (let i = 0; i < 100 && waiting === 0; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        waiting = (await peer.query(WAITING_SQL)).rows[0].n as number;
      }
      expect(waiting).toBe(1);
      expect((await peer.query('SELECT id FROM app.leave_request WHERE id = $1 FOR UPDATE NOWAIT', [id])).rowCount).toBe(1);
      await peer.query('COMMIT');
      expect((await pending).status).toBe(200);
    } finally {
      await peer.query('ROLLBACK');
      await peer.end();
    }
    const rows = (await env.admin.query(`SELECT units::text AS units, reversal_of_id IS NOT NULL AS reversal
      FROM app.leave_ledger WHERE source_id = $1 ORDER BY created_at, id`, [id])).rows;
    expect(rows).toEqual([{ units: '-8.0000', reversal: false }, { units: '8.0000', reversal: true }]);
  });
});
```

### §2 src/server/hr/leave/requestRules.ts — reverseApprovedLeave 잠금 위치 되돌리기
- :105 `  await lockAttendance(client, companyId);` 를 지운다.
- :95 `export async function reverseApprovedLeave(client: PoolClient, companyId: string, id: string, reason: string): Promise<void> {` 바로 다음 줄(:96 `  const req = await readLeaveRequest(client, companyId, id);` 앞)에 `  await lockAttendance(client, companyId);` 를 넣는다.
- 결과 순서: lockAttendance → readLeaveRequest(FOR UPDATE) → 취소됨·비법정이면 return → USE 조회 → 없으면 return → assertOpen → 역분개 INSERT.
- 줄 수는 114 그대로다. 같은 파일의 다른 lockAttendance 줄(:61 assertSubmittable 안, :74 applyApproval 안)과 다른 함수는 바꾸지 않는다.
- 함수 위 주석(:94)은 그대로 둔다.

### §3 확인·보고·커밋
- verify 를 포그라운드로 한 번 돌린다.
- REPORT_PGR162-LVFIX2.md: §1 실패 확인 줄(55P03 이 보여야 한다), 바꾼 줄(파일:줄 전·후), `wc -l` 두 파일, verify 끝 15줄과 exit code.

## 허용
- owns 의 3개 파일만 고친다. verify exit 0 이면 아래 한 줄로 커밋한다.
git commit -m "fix(hr): PGR162 승인 휴가 취소는 근태 잠금을 신청 행 잠금보다 먼저(문장 트리거 순서와 맞춤)"

## 보고
1. 수정한 파일과 `wc -l`
2. verify 출력 끝 15줄과 exit code
3. `git log -1 --stat`

## 금지
- reverseApprovedLeave 에서 lockAttendance 를 아예 빼거나 두 번 부르는 것 금지(§2 위치 하나만). assertOpen·역분개 INSERT·NOT EXISTS 조건·statutoryBucket 검사를 바꾸는 것 금지.
- §1 시험의 it 이름·expect·대기 횟수(100)·간격(50)을 바꾸거나 지우거나 skip 하는 것 금지. 시험 시간 제한을 바꾸는 것 금지. tests/pg 의 다른 시험 수정 금지.
- G2 본인 철회 라우트·hr_approval_hr2.ts·transition/cancel 범용 라우트 수정 금지. 마이그레이션 수정 금지. 기능 삭제·503 대체 금지.
- `as any` 금지. 새 코드에 `userId`·`companyCode`·`createdAt`·`updatedAt`·`isDeleted` 식별자 금지(eslint.config.mjs:41-63). eslint-disable 금지.
- 운영 DB·push 금지. owns 밖 파일 수정 금지. BOM 금지.
