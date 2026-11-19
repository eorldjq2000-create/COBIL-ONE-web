---
intent: "PGR118-CANCELROWS: 범용 취소(src/app/api/v2/r/[resource]/[id]/cancel/route.ts → src/server/resources/sql.ts:126~132 buildCancel)는 status 를 그대로 두고 cancelled_at 만 찍는다. 범용 목록(sql.ts:39~40)은 취소 행을 숨기지만, 직접 쓴 집계·목록 조회 8개 파일 13곳은 취소한 행을 그대로 센다 — 승인 뒤 취소한 수주가 영업 요약·포털 진행 중 주문에 남고, 취소한 공지가 전 직원에게 계속 뜬다. 각 조회에 cancelled_at IS NULL 을 넣는다"
risk: medium
base: fa68ff46
owns:
  - src/server/sales/summary.ts
  - src/server/portal/w4/orders.ts
  - src/server/portal/w4/summary.ts
  - src/server/groupware/w4/rental.ts
  - src/server/operations/w4/notices.ts
  - src/server/operations/w4/support.ts
  - src/server/operations/w4/privacy.ts
  - src/server/portal/w4/invites.ts
  - tests/pg/pgr118_cancelled_rows_hidden.test.ts
  - PLAN.md
  - REPORT.md
owns_source: "클로드 조사(rebuild/pgr35-all fa68ff46). 대상 표 전부 app._record_template 로 cancelled_at 열이 있고(0001_init.sql:110~136, system_notice 0027·privacy_request 0028 은 직접 선언), CHECK 로 cancelled_at·cancelled_by·cancel_reason 이 함께 채워진다. 모든 업무 표에 강제 RLS(0001_init.sql:3889~3896)라 회사 격리는 이미 안전하다. 호출부는 각 함수당 라우트 1개(src/app/api/v2/sales/summary·portal/orders·portal/summary·groupware/assets/overview·operations/notices·operations/support·operations/privacy-requests·portal/invites 의 route.ts)뿐이다. 시험의 INSERT·취소는 클로드가 11-20 03:3x 남은 시험 DB 에서 롤백 트랜잭션으로 그대로 실행해 제약을 통과함을 확인했다. 시드(tests/pg/fixtures/seed.ts)는 대상 표에 행을 넣지 않아 기대값이 정확한 숫자다. 단건 조회(orders.ts:42 getPortalOrderById)는 범용 단건 조회(sql.ts)처럼 취소 행을 보이므로 이번에 바꾸지 않는다"
tests_checked:
  - "tests/pg/w4_u_summary_delivery.test.ts(포털 요약 in_progress_orders=2·shipments_this_month=1)는 수정 없이 통과해야 한다 — 그 시험엔 취소 행이 없다"
  - "tests/pg 중 취소 행을 만든 뒤 이 8개 함수·라우트를 부르는 시험은 없다(클로드 grep: pgr58_portal_admin_guard·w4_u_documents 는 company_setting·portal_document_access 만 취소)"
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr118_cancelled_rows_hidden.test.ts tests/pg/w4_u_summary_delivery.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/lint-flat.mjs
attempt: 1
open:
  - none
---

# PGR118-CANCELROWS — 직접 쓴 집계·목록 조회에서 취소한 행 빼기

이 계약의 커밋 명령: `git commit -m "PGR118-CANCELROWS: 영업 요약·포털 주문/요약·렌탈 현황·공지·헬프데스크·개인정보 요청·포털 초대 조회에 취소 행 제외 조건 추가"`

## 할 일 (순서대로, 글자 그대로)

### §1 실패하는 시험 먼저
새 파일 `tests/pg/pgr118_cancelled_rows_hidden.test.ts` 를 아래 내용 그대로 만든다(한 글자도 바꾸지 마라). 만든 뒤 `npx vitest run -c vitest.pg.config.mts tests/pg/pgr118_cancelled_rows_hidden.test.ts` 를 포그라운드로 돌려 4개 시험이 모두 **실패**하는 것을 확인하고, 실패한 단언(expected/received) 4줄을 REPORT.md 의 "## 고치기 전" 절에 적는다. 기대: 영업 요약 pipeline_krw 가 '6000', 포털 목록 2건, 렌탈 assets.total 2, 공지 2건 등 취소 행이 더해진 값이 나온다.

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, type PoolClient } from 'pg';
import crypto from 'node:crypto';
import { adminConfig, cleanupTestDb, initTestDb, type TestEnv } from './fixtures/pgr3_0_fixture';
import { getSalesSummary } from '../../src/server/sales/summary';
import { listPortalOrders } from '../../src/server/portal/w4/orders';
import { getPortalSummary } from '../../src/server/portal/w4/summary';
import type { PortalSessionContext } from '../../src/server/portal/w4/types';
import { getAssetsOverview } from '../../src/server/groupware/w4/rental';
import { listActiveSystemNotices } from '../../src/server/operations/w4/notices';
import { listSupportTickets } from '../../src/server/operations/w4/support';
import { listPrivacyRequests } from '../../src/server/operations/w4/privacy';
import { listCompanyInvites } from '../../src/server/portal/w4/invites';

// PGR118: 범용 취소(/api/v2/r/[resource]/[id]/cancel)는 status 를 그대로 두고 cancelled_at 만 찍는다.
// 직접 쓴 집계·목록 조회가 취소된 행을 빼는지 본다. 각 표에 살아 있는 행 1건과 취소된 행 1건을 넣는다.
describe('PGR118 취소된 행은 요약·목록에서 빠진다', () => {
  let env: TestEnv;
  let client: Client;
  let pc: PoolClient;
  let C: string;
  const id = () => crypto.randomUUID();
  const ids = {
    oppLive: id(), oppGone: id(),
    soLive: id(), soGone: id(), solLive: id(),
    srLive: id(), srGone: id(), srlLive: id(), srlGoneLine: id(), srlOfGone: id(),
    tgLive: id(), tgGone: id(),
    shLive: id(), shGone: id(),
    raLive: id(), raGone: id(), rcLive: id(), rcGone: id(),
    ntLive: id(), ntGone: id(),
    hdLive: id(), hdGone: id(),
    prLive: id(), prGone: id(),
    ivLive: id(), ivGone: id(),
  };
  const cancel = (table: string, rowIds: string[]) =>
    client.query(
      `UPDATE app.${table} SET cancelled_at = clock_timestamp(), cancelled_by = $1, cancel_reason = 'PGR118 시험 취소' WHERE id = ANY($2::uuid[])`,
      [env.seed.memberAId, rowIds]
    );

  beforeAll(async () => {
    env = await initTestDb('pgr118_cancel');
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    pc = client as unknown as PoolClient;
    C = env.seed.companyAId;
    const P = env.seed.partyId;

    await client.query(
      `INSERT INTO app.crm_opportunity (id, company_id, opportunity_no, stage, status, expected_amount_krw) VALUES
       ($1, $3, 'OPP-LIVE', 'PROPOSAL', 'OPEN', 1000), ($2, $3, 'OPP-GONE', 'PROPOSAL', 'OPEN', 5000)`,
      [ids.oppLive, ids.oppGone, C]
    );
    await client.query(
      `INSERT INTO app.sales_order (id, company_id, document_no, party_id, order_date, status, total_amount_krw) VALUES
       ($1, $3, 'SO-LIVE', $4, CURRENT_DATE, 'APPROVED', 2000), ($2, $3, 'SO-GONE', $4, CURRENT_DATE, 'APPROVED', 7000)`,
      [ids.soLive, ids.soGone, C, P]
    );
    await client.query(
      `INSERT INTO app.sales_order_line (id, company_id, sales_order_id, line_no, item_id, quantity, unit_price)
       VALUES ($1, $2, $3, 1, $4, 10, 100)`,
      [ids.solLive, C, ids.soLive, env.seed.itemId]
    );
    await client.query(
      `INSERT INTO app.sales_return (id, company_id, document_no, sales_order_id, requested_on, status) VALUES
       ($1, $3, 'SR-LIVE', $4, CURRENT_DATE, 'APPROVED'), ($2, $3, 'SR-GONE', $4, CURRENT_DATE, 'APPROVED')`,
      [ids.srLive, ids.srGone, C, ids.soLive]
    );
    await client.query(
      `INSERT INTO app.sales_return_line (id, company_id, sales_return_id, sales_order_line_id, quantity, reason) VALUES
       ($1, $4, $5, $7, 2, '불량'), ($2, $4, $5, $7, 4, '불량'), ($3, $4, $6, $7, 3, '불량')`,
      [ids.srlLive, ids.srlGoneLine, ids.srlOfGone, C, ids.srLive, ids.srGone, ids.solLive]
    );
    await client.query(
      `INSERT INTO app.sales_target (id, company_id, target_year, target_period, target_amount_krw, achieved_amount_krw, status) VALUES
       ($1, $3, 2026, 'Y', 10000, 1000, 'ACTIVE'), ($2, $3, 2026, 'H1', 90000, 9000, 'ACTIVE')`,
      [ids.tgLive, ids.tgGone, C]
    );
    await client.query(
      `INSERT INTO app.shipment (id, company_id, document_no, sales_order_id, status, shipped_at, tracking_no) VALUES
       ($1, $3, 'SH-LIVE', $4, 'SHIPPED', clock_timestamp(), 'TRK-118-1'), ($2, $3, 'SH-GONE', $4, 'SHIPPED', clock_timestamp(), 'TRK-118-2')`,
      [ids.shLive, ids.shGone, C, ids.soLive]
    );
    await client.query(
      `INSERT INTO app.rental_asset (id, company_id, asset_no, item_id, status) VALUES
       ($1, $3, 'RA-LIVE', $4, 'AVAILABLE'), ($2, $3, 'RA-GONE', $4, 'AVAILABLE')`,
      [ids.raLive, ids.raGone, C, env.seed.itemId]
    );
    await client.query(
      `INSERT INTO app.rental_contract (id, company_id, contract_no, party_id, rental_asset_id, starts_on, billing_cycle, periodic_amount_krw, status) VALUES
       ($1, $3, 'RC-LIVE', $4, $5, CURRENT_DATE, 'MONTHLY', 300, 'ACTIVE'), ($2, $3, 'RC-GONE', $4, $6, CURRENT_DATE, 'MONTHLY', 900, 'ACTIVE')`,
      [ids.rcLive, ids.rcGone, C, P, ids.raLive, ids.raGone]
    );
    await client.query(
      `INSERT INTO app.system_notice (id, company_id, title, body, severity, starts_at, status) VALUES
       ($1, $3, '살아 있는 공지', '본문', 'INFO', clock_timestamp() - interval '1 hour', 'ACTIVE'),
       ($2, $3, '취소한 공지', '본문', 'INFO', clock_timestamp() - interval '1 hour', 'ACTIVE')`,
      [ids.ntLive, ids.ntGone, C]
    );
    await client.query(
      `INSERT INTO app.helpdesk_ticket (id, company_id, ticket_no, requester_id, subject, priority, status) VALUES
       ($1, $3, 'HD-LIVE', $4, '살아 있는 문의', 'NORMAL', 'OPEN'), ($2, $3, 'HD-GONE', $4, '취소한 문의', 'NORMAL', 'OPEN')`,
      [ids.hdLive, ids.hdGone, C, env.seed.memberAId]
    );
    await client.query(
      `INSERT INTO app.privacy_request (id, company_id, request_type, subject_email_hash, due_at, status) VALUES
       ($1, $3, 'ACCESS', repeat('a', 64), clock_timestamp() + interval '30 days', 'RECEIVED'),
       ($2, $3, 'ACCESS', repeat('b', 64), clock_timestamp() + interval '30 days', 'RECEIVED')`,
      [ids.prLive, ids.prGone, C]
    );
    await client.query(
      `INSERT INTO app.portal_invite (id, company_id, party_id, token_hash, expires_at) VALUES
       ($1, $3, $4, $5, clock_timestamp() + interval '7 days'), ($2, $3, $4, $6, clock_timestamp() + interval '7 days')`,
      [ids.ivLive, ids.ivGone, C, P, crypto.randomBytes(32), crypto.randomBytes(32)]
    );

    await cancel('crm_opportunity', [ids.oppGone]);
    await cancel('sales_order', [ids.soGone]);
    await cancel('sales_return', [ids.srGone]);
    await cancel('sales_return_line', [ids.srlGoneLine]);
    await cancel('sales_target', [ids.tgGone]);
    await cancel('shipment', [ids.shGone]);
    await cancel('rental_contract', [ids.rcGone]);
    await cancel('rental_asset', [ids.raGone]);
    await cancel('system_notice', [ids.ntGone]);
    await cancel('helpdesk_ticket', [ids.hdGone]);
    await cancel('privacy_request', [ids.prGone]);
    await cancel('portal_invite', [ids.ivGone]);
  }, 120_000);

  afterAll(async () => {
    await client?.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('영업 요약: 취소한 기회·수주·반품·반품 줄·목표를 빼고 합한다', async () => {
    const s = await getSalesSummary(pc, C, {} as never);
    expect(s.pipeline_krw).toBe('1000');
    expect(s.orders_krw).toBe('2000');
    expect(s.returns_krw).toBe('200');
    expect(s.net_sales_krw).toBe('1800');
    expect(s.counts).toEqual({ opportunities: 1, orders: 1, returns: 1 });
    expect(s.target.target_krw).toBe('10000');
    expect(s.target.achieved_krw).toBe('1000');
    expect(s.target.achievement_rate_percent).toBe(10);
  });

  it('포털 주문 목록·건수와 포털 요약은 취소한 주문·출하를 빼고 센다', async () => {
    const session = { companyId: C, partyId: env.seed.partyId } as PortalSessionContext;
    const list = await listPortalOrders(pc, session, {});
    expect(list.rows.map((r) => r.id)).toEqual([ids.soLive]);
    expect(list.total).toBe(1);
    const sum = await getPortalSummary(pc, session);
    expect(sum.in_progress_orders).toBe(1);
    expect(sum.shipments_this_month).toBe(1);
  });

  it('렌탈 자산 현황은 취소한 자산·계약을 빼고 센다', async () => {
    const ov = await getAssetsOverview(pc, C);
    expect(ov.assets).toEqual({ total: 1, available: 1, rented: 0 });
    expect(ov.contracts).toEqual({ total: 1, active: 1, draft: 0 });
    expect(ov.monthlyRevenueKrw).toBe(300);
  });

  it('공지·헬프데스크·개인정보 요청·포털 초대 목록은 취소한 행을 보여 주지 않는다', async () => {
    expect((await listActiveSystemNotices(client, C)).map((r) => r.id)).toEqual([ids.ntLive]);
    expect((await listSupportTickets(client, C)).map((r) => r.id)).toEqual([ids.hdLive]);
    expect((await listSupportTickets(client, C, 'OPEN')).map((r) => r.id)).toEqual([ids.hdLive]);
    expect((await listPrivacyRequests(client, C)).map((r) => r.id)).toEqual([ids.prLive]);
    expect((await listPrivacyRequests(client, C, 'RECEIVED')).map((r) => r.id)).toEqual([ids.prLive]);
    expect((await listCompanyInvites(pc, C)).map((r) => r.id)).toEqual([ids.ivLive]);
    expect((await listCompanyInvites(pc, C, env.seed.partyId)).map((r) => r.id)).toEqual([ids.ivLive]);
  });
});
```

### §2 조회 13곳 고치기 (바꿀 줄만, 나머지는 그대로)
각 항목은 "찾을 글자 → 바꿀 글자" 다. 줄 번호는 base fa68ff46 기준이다.

**src/server/sales/summary.ts**
1. :17 `WHERE company_id = $1 AND status = 'OPEN' ${branchFilter}` → `WHERE company_id = $1 AND status = 'OPEN' AND cancelled_at IS NULL ${branchFilter}`
2. :25 `WHERE company_id = $1 AND status IN ('APPROVED', 'PARTIALLY_FULFILLED', 'FULFILLED') ${branchFilter}` → `WHERE company_id = $1 AND status IN ('APPROVED', 'PARTIALLY_FULFILLED', 'FULFILLED') AND cancelled_at IS NULL ${branchFilter}`
3. :35 그 줄의 `sr.status IN ('APPROVED', 'RECEIVED', 'REFUNDED', 'CLOSED')` 바로 뒤(같은 줄, 이어지는 `${branchFilter ?` 앞)에 ` AND sr.cancelled_at IS NULL AND srl.cancelled_at IS NULL` 을 넣는다. 그 줄의 나머지는 그대로.
4. :49 `WHERE company_id = $1 AND status = 'ACTIVE' ${branchFilter}` → `WHERE company_id = $1 AND status = 'ACTIVE' AND cancelled_at IS NULL ${branchFilter}`

**src/server/portal/w4/orders.ts** (listPortalOrders 안 두 곳만. :42 getPortalOrderById 의 `AND id = $3` 줄은 바꾸지 마라)
5. :15 `     WHERE company_id = $1 AND party_id = $2` (다음 줄이 ORDER BY) → `     WHERE company_id = $1 AND party_id = $2 AND cancelled_at IS NULL`
6. :24 `     WHERE company_id = $1 AND party_id = $2` 뒤(같은 줄, 줄 끝 백틱·쉼표 앞)에 ` AND cancelled_at IS NULL` 을 넣는다.

**src/server/portal/w4/summary.ts**
7. :21 `          AND so.status IN ('APPROVED', 'PARTIALLY_FULFILLED')` 줄 바로 다음에 새 줄 `          AND so.cancelled_at IS NULL` 을 넣는다.
8. :29 `          AND s.status <> 'CANCELLED'` 줄 바로 다음에 새 줄 `          AND s.cancelled_at IS NULL` 을 넣는다.

**src/server/groupware/w4/rental.ts** (getAssetsOverview 안 두 곳만. :9·:18·:34·:62 는 바꾸지 마라)
9. :79 `FROM app.rental_asset WHERE company_id = $1::uuid` 뒤(같은 줄, 줄 끝 백틱·쉼표 앞)에 ` AND cancelled_at IS NULL` 을 넣는다.
10. :86 `FROM app.rental_contract WHERE company_id = $1::uuid` 뒤(같은 줄, 줄 끝 백틱·쉼표 앞)에 ` AND cancelled_at IS NULL` 을 넣는다.

**src/server/operations/w4/notices.ts**
11. :42 `       AND status = 'ACTIVE'` 줄 바로 다음에 새 줄 `       AND cancelled_at IS NULL` 을 넣는다.

**src/server/operations/w4/support.ts·privacy.ts**
12. support.ts:35 와 privacy.ts:44 의 `  let where = 'company_id = $1';` → `  let where = 'company_id = $1 AND cancelled_at IS NULL';` (두 파일 각각 한 곳)

**src/server/portal/w4/invites.ts**
13. :86 `               WHERE company_id = $1` 뒤(같은 줄, 줄 끝 백틱·세미콜론 앞)에 ` AND cancelled_at IS NULL` 을 넣는다.

### §3 verify 를 포그라운드로 돌려 exit 0 확인 후 커밋
verify 를 백그라운드로 띄우지 마라. exit 0 이면:
`git add src/server/sales/summary.ts src/server/portal/w4/orders.ts src/server/portal/w4/summary.ts src/server/groupware/w4/rental.ts src/server/operations/w4/notices.ts src/server/operations/w4/support.ts src/server/operations/w4/privacy.ts src/server/portal/w4/invites.ts tests/pg/pgr118_cancelled_rows_hidden.test.ts`
그 다음 맨 위 "이 계약의 커밋 명령" 줄을 그대로 실행한다. REPORT.md 에 "## 고친 뒤" 절을 덧붙여 verify 출력 마지막 20줄과 두 시험 파일의 통과 수를 적는다.

## 허용
- §1 새 시험 파일, §2 의 13곳 바꿈, verify 실행, 커밋, REPORT.md 작성.

## 금지
- 시험 파일 내용 바꾸기 금지 — 기대값·단언(toBe·toEqual)을 고치거나 지우거나 skip 하지 마라. 시험이 고친 뒤에도 실패하면 출력을 REPORT.md 에 적고 멈춘다.
- src/server/portal/w4/orders.ts:42(getPortalOrderById)·src/server/groupware/w4/rental.ts:9·18·34·62·src/server/operations/w4/support.ts:53(getTicketComments)·src/server/resources/sql.ts:39 수정 금지.
- status 조건을 지우거나 바꾸지 마라(예: :17 의 `status = 'OPEN'` 은 그대로 두고 조건만 더한다).
- tests/pg/w4_u_summary_delivery.test.ts:1 이하 기존 시험 수정 금지. --no-verify 금지. owns 밖 파일 수정 금지.
