import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './fixtures/seed';
import { getResource, initDefaultResources } from '../../src/server/resources/index';
import { buildList } from '../../src/server/resources/sql';

// 쿼리 플랜 트리에서 특정 조건을 만족하는 노드들을 재귀 수집
interface PlanNode {
  'Node Type': string;
  'Relation Name'?: string;
  'Total Cost': number;
  'Startup Cost': number;
  'Index Name'?: string;
  Plans?: PlanNode[];
}

function collectPlanNodes(node: PlanNode): PlanNode[] {
  const nodes: PlanNode[] = [node];
  if (node.Plans && Array.isArray(node.Plans)) {
    for (const child of node.Plans) {
      nodes.push(...collectPlanNodes(child));
    }
  }
  return nodes;
}

describe('PGR12-PERF1: 대표 목록 조회 5개 EXPLAIN 실행계획 검증 (tests/pg/list_query_plan.test.ts)', () => {
  const testDbName = `cobil_pgtest_lqp_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let adminClient: Client;
  let appClient: Client;
  let seed: SeedData;
  let companyId: string;

  beforeAll(async () => {
    initDefaultResources();

    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${testDbName}`);
    await admin.end();

    // 1. 전체 마이그레이션 적용 (0001_init.sql ~ 0032_perf_indexes.sql)
    await migrate({ database: testDbName, pgConfig: adminConfig });

    adminClient = new Client({ ...adminConfig, database: testDbName });
    await adminClient.connect();

    seed = await seedTestData(adminClient);
    companyId = seed.companyAId;

    // 2. 회사 1개 x 대표 5개 테이블 각 2만 행 고속 시드 (총 10만 행)
    // session_replication_role = replica 설정으로 대량 시드 시 감사/검증 트리거 실행을 생략하여 속도를 대폭 개선한다.
    const seedStart = Date.now();
    await adminClient.query('BEGIN');
    await adminClient.query("SET LOCAL session_replication_role = 'replica'");

    // 1) journal_entry 20,000행
    await adminClient.query(
      `
      INSERT INTO app.journal_entry (
        company_id, document_no, posting_date, description, idempotency_key, created_at
      )
      SELECT
        $1,
        'JN-S-' || g,
        '2026-05-01'::date,
        'Journal entry ' || g,
        'jrn-perf-seed-' || g,
        now() - (g || ' seconds')::interval
      FROM generate_series(1, 20000) AS g
    `,
      [companyId]
    );

    // 2) stock_movement 20,000행
    await adminClient.query(
      `
      INSERT INTO app.stock_movement (
        company_id, movement_no, item_id, to_location_id, quantity, movement_date,
        movement_type, source_type, source_id, idempotency_key, created_at
      )
      SELECT
        $1,
        'SM-S-' || g,
        $2,
        $3,
        10,
        '2026-05-01'::date,
        'IN',
        'MANUAL',
        gen_random_uuid(),
        'sm-perf-seed-' || g,
        now() - (g || ' seconds')::interval
      FROM generate_series(1, 20000) AS g
    `,
      [companyId, seed.itemId, seed.locationId]
    );

    // 3) sales_order 20,000행
    await adminClient.query(
      `
      INSERT INTO app.sales_order (
        company_id, document_no, party_id, order_date, created_at
      )
      SELECT
        $1,
        'SO-S-' || g,
        $2,
        '2026-05-01'::date,
        now() - (g || ' seconds')::interval
      FROM generate_series(1, 20000) AS g
    `,
      [companyId, seed.partyId]
    );

    // 4) purchase_order 20,000행
    await adminClient.query(
      `
      INSERT INTO app.purchase_order (
        company_id, document_no, supplier_id, order_date, created_at
      )
      SELECT
        $1,
        'PO-S-' || g,
        $2,
        '2026-05-01'::date,
        now() - (g || ' seconds')::interval
      FROM generate_series(1, 20000) AS g
    `,
      [companyId, seed.partyId]
    );

    // 5) attendance_day 20,000행 (100명 x 200일)
    await adminClient.query(
      `
      INSERT INTO app.employee (id, company_id, employee_no, name, hired_on)
      SELECT gen_random_uuid(), $1, 'EMP-' || e, 'Emp ' || e, '2020-01-01'::date
      FROM generate_series(1, 100) AS e
    `,
      [companyId]
    );

    await adminClient.query(
      `
      INSERT INTO app.attendance_day (
        company_id, employee_id, work_date, created_at
      )
      SELECT
        $1,
        e.id,
        '2026-01-01'::date + (d.d || ' days')::interval,
        now() - ((d.d * 100 + e.rn) || ' seconds')::interval
      FROM (
        SELECT id, row_number() over () as rn FROM app.employee WHERE company_id = $1
      ) e
      CROSS JOIN generate_series(1, 200) AS d(d)
    `,
      [companyId]
    );

    await adminClient.query('COMMIT');
    await adminClient.query("SET session_replication_role = 'origin'");
    console.log(`[list_query_plan] Seed duration: ${Date.now() - seedStart}ms`);

    // 3. 통계 갱신
    await adminClient.query(`
      ANALYZE app.journal_entry;
      ANALYZE app.stock_movement;
      ANALYZE app.sales_order;
      ANALYZE app.purchase_order;
      ANALYZE app.attendance_day;
    `);

    // 4. 앱 런타임 사용자 연결
    appClient = new Client({
      host: '127.0.0.1',
      port: 5432,
      user: 'cobil_app',
      database: testDbName,
    });
    await appClient.connect();
  });

  afterAll(async () => {
    if (appClient) await appClient.end();
    if (adminClient) await adminClient.end();
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.end();
  });

  const cases = [
    {
      title: '1. 전표 목록 (journal-entries -> app.journal_entry)',
      resourceName: 'journal-entries',
      tableName: 'journal_entry',
      expectedIndex: 'idx_journal_entry_company_created_id',
    },
    {
      title: '2. 재고 수불 (stock-movements -> app.stock_movement)',
      resourceName: 'stock-movements',
      tableName: 'stock_movement',
      expectedIndex: 'idx_stock_movement_company_created_id',
    },
    {
      title: '3. 판매주문 (sales-orders -> app.sales_order)',
      resourceName: 'sales-orders',
      tableName: 'sales_order',
      expectedIndex: 'idx_sales_order_company_created_id',
    },
    {
      title: '4. 구매주문 (purchase-orders -> app.purchase_order)',
      resourceName: 'purchase-orders',
      tableName: 'purchase_order',
      expectedIndex: 'idx_purchase_order_company_created_id',
    },
    {
      title: '5. 근태 목록 (attendance-days -> app.attendance_day)',
      resourceName: 'attendance-days',
      tableName: 'attendance_day',
      expectedIndex: 'idx_attendance_day_company_created_id',
    },
  ];

  for (const c of cases) {
    it(`${c.title}: 2만 행 테이블에서 Seq Scan 없이 인덱스 스캔 및 비용 상한(Total Cost < 100) 검증`, async () => {
      await appClient.query('BEGIN');
      try {
        // RLS 테넌트 세션 활성화
        await appClient.query('SELECT app.begin_request($1, $2)', [
          seed.userAId,
          companyId,
        ]);

        const resource = getResource(c.resourceName);
        expect(resource).toBeDefined();

        // registry 기반 실제 list SQL 생성기 호출 (limit 50, offset 0)
        const q = buildList(resource!, {}, 0, 50);

        const expRes = await appClient.query(
          `EXPLAIN (FORMAT JSON) ${q.text}`,
          q.values
        );
        const topPlan = expRes.rows[0]['QUERY PLAN'][0].Plan as PlanNode;
        const allNodes = collectPlanNodes(topPlan);

        // 1. 큰 대상 테이블에 대한 Seq Scan 이 전혀 없어야 함
        const seqScanOnTarget = allNodes.find(
          (n) => n['Node Type'] === 'Seq Scan' && n['Relation Name'] === c.tableName
        );
        expect(seqScanOnTarget).toBeUndefined();

        // 2. 해당 테이블 전용 성능 인덱스(Index Scan)를 타야 함
        const indexScanOnTarget = allNodes.find(
          (n) =>
            (n['Node Type'] === 'Index Scan' || n['Node Type'] === 'Index Only Scan') &&
            n['Relation Name'] === c.tableName
        );
        expect(indexScanOnTarget).toBeDefined();
        expect(indexScanOnTarget?.['Index Name']).toBe(c.expectedIndex);

        // 3. 전체 비용(Total Cost)이 100 이하(실제 약 30~50)로 상한 내에 수렴해야 함
        expect(topPlan['Total Cost']).toBeLessThan(100);
      } finally {
        await appClient.query('ROLLBACK');
      }
    });
  }
});
