---
intent: "PGR120-CANCELPARENT: 범용 취소로 취소한 렌탈 계약에도 청구 일정(src/server/groupware/w4/rentalBilling.ts:24~29 billRentalContract)과 보증금 처리(:119~123 depositRentalContract)가 계약을 그대로 읽어 진행되고, 컴플라이언스 요약(src/server/operations/w4/compliance.ts:40~47)은 취소한 개인정보 요청까지 센다. 세 조회에 cancelled_at IS NULL 을 넣는다"
risk: medium
base: 77412575
bundle: "후속 후보 중 마이그레이션·업무 판단이 필요 없는 것은 이 두 파일뿐이라 묶을 진행 중 계약이 없다(나머지는 DB 함수·유일 색인 마이그레이션 또는 전이 규칙 판단 대기)"
owns:
  - src/server/groupware/w4/rentalBilling.ts
  - src/server/operations/w4/compliance.ts
  - tests/pg/pgr120_cancelled_parent_guard.test.ts
  - PLAN.md
  - REPORT.md
owns_source: "클로드 조사(rebuild/pgr35-all 77412575). 호출부: billRentalContract 는 src/app/api/v2/groupware/rental-contracts/[id]/bill/route.ts·src/app/api/rental/billings/route.ts·src/app/api/rental/cron/billing/route.ts, depositRentalContract 는 .../[id]/deposit/route.ts, getComplianceReport 는 src/app/api/v2/operations/compliance/route.ts 뿐이다. 세 함수를 직접 부르는 기존 시험은 없다(tests 전체 grep). 렌탈 계약은 PGR119 부터 DRAFT 에서만 범용 취소되지만, 그 전에 ACTIVE 로 취소된 행이 남아 있을 수 있다. privacy_request 는 privacy-requests 자원(subscription_ai_portal_portal.ts:91·94)이 범용 취소를 허용한다. legal_hold·destruction_job 은 취소 경로가 없어 이번에 바꾸지 않는다. 청구 멱등성은 DB 유일 색인(company_id, idempotency_key)이 지키고 금액은 서버가 계약 금액으로 정하며 이번 변경과 무관하다. 시험 INSERT·취소·청구 INSERT·outbox INSERT 는 클로드가 11-20 남은 시험 DB 에서 롤백 트랜잭션으로 돌려 통과를 확인했다(amount_krw 는 문자열 '300')"
tests_checked:
  - "rentalBilling·compliance 를 import 하거나 그 라우트를 부르는 기존 시험은 없다 — 새 시험 파일만 이 동작을 본다"
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr120_cancelled_parent_guard.test.ts tests/pg/pgr118_cancelled_rows_hidden.test.ts tests/pg/pgr119_cancel_status_guard.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/lint-flat.mjs
attempt: 1
open:
  - none
---

# PGR120-CANCELPARENT — 취소한 렌탈 계약·개인정보 요청을 청구·집계에서 빼기

이 계약의 커밋 명령: `git commit -m "PGR120-CANCELPARENT: 취소한 렌탈 계약의 청구·보증금 처리 차단, 컴플라이언스 개인정보 요청 집계에서 취소 행 제외"`

## 할 일 (순서대로, 글자 그대로)

### §1 실패하는 시험 먼저
새 파일 `tests/pg/pgr120_cancelled_parent_guard.test.ts` 를 아래 내용 그대로 만든다(한 글자도 바꾸지 마라). 만든 뒤 `npx vitest run -c vitest.pg.config.mts tests/pg/pgr120_cancelled_parent_guard.test.ts` 를 포그라운드로 돌려 3개 시험이 모두 **실패**하는 것을 확인하고, 실패한 단언(expected/received)을 REPORT.md 의 "## 고치기 전" 절에 적는다. 기대: 취소 계약 청구가 거절되지 않음, 취소 계약 보증금이 503 문구, 개인정보 요청 total 2.

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, type PoolClient } from 'pg';
import crypto from 'node:crypto';
import { adminConfig, cleanupTestDb, initTestDb, type TestEnv } from './fixtures/pgr3_0_fixture';
import { billRentalContract, depositRentalContract } from '../../src/server/groupware/w4/rentalBilling';
import { getComplianceReport } from '../../src/server/operations/w4/compliance';

// PGR120: 범용 취소로 취소한 렌탈 계약에 청구·보증금을 걸 수 없고, 컴플라이언스 개인정보 요청 집계는 취소 행을 빼고 센다.
describe('PGR120 취소된 계약·요청은 청구·집계에서 빠진다', () => {
  let env: TestEnv;
  let client: Client;
  let pc: PoolClient;
  let C: string;
  let M: string;
  const id = () => crypto.randomUUID();
  const ids = { raLive: id(), raGone: id(), rcLive: id(), rcGone: id(), prLive: id(), prGone: id() };
  const cancel = (table: string, rowIds: string[]) =>
    client.query(
      `UPDATE app.${table} SET cancelled_at = clock_timestamp(), cancelled_by = $1, cancel_reason = 'PGR120 시험 취소' WHERE id = ANY($2::uuid[])`,
      [M, rowIds]
    );

  beforeAll(async () => {
    env = await initTestDb('pgr120_cancel');
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    pc = client as unknown as PoolClient;
    C = env.seed.companyAId;
    M = env.seed.memberAId;
    const P = env.seed.partyId;
    await client.query(
      `INSERT INTO app.rental_asset (id, company_id, asset_no, item_id, status) VALUES
       ($1, $3, 'RA-120-LIVE', $4, 'RENTED'), ($2, $3, 'RA-120-GONE', $4, 'RENTED')`,
      [ids.raLive, ids.raGone, C, env.seed.itemId]
    );
    await client.query(
      `INSERT INTO app.rental_contract (id, company_id, contract_no, party_id, rental_asset_id, starts_on, billing_cycle, periodic_amount_krw, status) VALUES
       ($1, $3, 'RC-120-LIVE', $4, $5, DATE '2026-01-01', 'MONTHLY', 300, 'ACTIVE'),
       ($2, $3, 'RC-120-GONE', $4, $6, DATE '2026-01-01', 'MONTHLY', 900, 'ACTIVE')`,
      [ids.rcLive, ids.rcGone, C, P, ids.raLive, ids.raGone]
    );
    await client.query(
      `INSERT INTO app.privacy_request (id, company_id, request_type, subject_email_hash, due_at, status) VALUES
       ($1, $3, 'ACCESS', repeat('c', 64), clock_timestamp() + interval '30 days', 'RECEIVED'),
       ($2, $3, 'ACCESS', repeat('d', 64), clock_timestamp() + interval '30 days', 'RECEIVED')`,
      [ids.prLive, ids.prGone, C]
    );
    await cancel('rental_contract', [ids.rcGone]);
    await cancel('privacy_request', [ids.prGone]);
  }, 120_000);

  afterAll(async () => {
    await client?.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('취소한 활성 계약에는 청구 일정을 만들지 않고 404, 살아 있는 계약은 그대로 만든다', async () => {
    await expect(
      billRentalContract(pc, C, M, ids.rcGone, { billing_date: '2026-02-01', idempotency_key: 'pgr120-gone' })
    ).rejects.toThrow('렌탈 계약을 찾을 수 없습니다');
    const gone = await client.query('SELECT count(*)::int AS n FROM app.rental_billing_schedule WHERE rental_contract_id = $1', [ids.rcGone]);
    expect(gone.rows[0].n).toBe(0);
    const ok = await billRentalContract(pc, C, M, ids.rcLive, { billing_date: '2026-02-01', idempotency_key: 'pgr120-live' });
    expect(ok.schedule.status).toBe('GENERATED');
    expect(ok.schedule.amount_krw).toBe('300');
  });

  it('취소한 계약의 보증금 처리는 404, 살아 있는 계약은 원장 연동 전 503', async () => {
    const input = { event_type: 'RECEIPT' as const, amount_krw: 1000, event_date: '2026-02-01' };
    await expect(depositRentalContract(pc, C, M, ids.rcGone, input)).rejects.toThrow('렌탈 계약을 찾을 수 없습니다');
    await expect(depositRentalContract(pc, C, M, ids.rcLive, input)).rejects.toThrow('보증금 전표 원장 연동(F/B)이 필요합니다');
  });

  it('컴플라이언스 개인정보 요청 집계는 취소한 요청을 빼고 센다', async () => {
    const r = await getComplianceReport(client, C);
    expect(r.privacy_requests).toEqual({ total: 1, received: 1, in_progress: 0, completed: 0, overdue: 0 });
  });
});
```

### §2 조회 세 곳 고치기 (바꿀 줄만, 나머지는 그대로)
줄 번호는 base 77412575 기준이다.

**src/server/groupware/w4/rentalBilling.ts**
1. :27 (billRentalContract 안, 다음 줄이 `     FOR UPDATE`,`) `     WHERE id = $1::uuid AND company_id = $2::uuid` → `     WHERE id = $1::uuid AND company_id = $2::uuid AND cancelled_at IS NULL`
2. :121 (depositRentalContract 안, 다음 줄이 `     FOR UPDATE`,`) `     WHERE id = $1::uuid AND company_id = $2::uuid` → `     WHERE id = $1::uuid AND company_id = $2::uuid AND cancelled_at IS NULL`

**src/server/operations/w4/compliance.ts**
3. :44 (FROM app.privacy_request 다음 줄) `     WHERE company_id = $1` → `     WHERE company_id = $1 AND cancelled_at IS NULL`. 같은 글자인 :26(destruction_job)·:67(backup_run)·:76(restore_drill) 줄은 바꾸지 마라.

### §3 verify 를 포그라운드로 돌려 exit 0 확인 후 커밋
verify 를 백그라운드로 띄우지 마라. exit 0 이면:
`git add src/server/groupware/w4/rentalBilling.ts src/server/operations/w4/compliance.ts tests/pg/pgr120_cancelled_parent_guard.test.ts`
그 다음 맨 위 "이 계약의 커밋 명령" 줄을 그대로 실행한다. REPORT.md 에 "## 고친 뒤" 절을 덧붙여 verify 출력 마지막 20줄과 새 시험 파일의 통과 수(3/3 기대)를 적는다. REPORT.md 는 커밋하지 마라.

## 허용
- §1 새 시험 파일, §2 의 세 줄 바꿈, verify 실행, 커밋, REPORT.md 작성.

## 금지
- 시험 파일 내용 바꾸기 금지 — 기대값·단언(toBe·toEqual·toThrow)을 고치거나 지우거나 skip 하지 마라. 시험이 고친 뒤에도 실패하면 출력을 REPORT.md 에 적고 멈춘다.
- rentalBilling.ts:36~43 의 ACTIVE 검사·:45~51 기간 검사·:53~67 중복 검사·:131~135 의 503 LEDGER_INTEGRATION_REQUIRED 를 지우거나 바꾸지 마라.
- compliance.ts:18~19 legal_hold·:25~27 destruction_job 조회 수정 금지. 마이그레이션 추가 금지. --no-verify 금지. owns 밖 파일 수정 금지.
