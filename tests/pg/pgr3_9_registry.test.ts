import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';
import {
  initTestDb,
  cleanupTestDb,
  createTestToken,
  makeReq,
  TestEnv,
  adminConfig,
} from './fixtures/pgr3_0_fixture';
import { registerResources, getResource } from '../../src/server/resources';
import { subscriptionaiportalResources } from '../../src/server/resources/domains/subscription_ai_portal';
import { GET as getList } from '../../src/app/api/v2/r/[resource]/route';
import { seedPgr39Data } from './fixtures/pgr3_9_seed';

const SERVER_COLS = new Set([
  'id',
  'company_id',
  'branch_id',
  'tax_unit_id',
  'created_at',
  'created_by',
  'updated_at',
  'updated_by',
  'cancelled_at',
  'cancelled_by',
  'cancel_reason',
  'row_version',
  'status',
  'document_no',
]);

const HIDDEN_PATTERN =
  /(cipher|hmac|hash|secret|token|password|ssn|resident|rrn|account_no|account_number|card_no|bank_account|encrypted|private)/i;
const JSON_PII_PATTERN = /(raw|payload|pii|personal|snapshot)/i;

describe('PGR3-9: 등록 전수 검사 (Registration Audit)', () => {
  let env: TestEnv;
  let tokenA: string;
  let client: Client;

  beforeAll(async () => {
    env = await initTestDb('pgr3_9_reg');
    tokenA = await createTestToken(env.seed.userAId);

    // 자원 등록 (이미 등록되어 있지 않으면 등록)
    if (!getResource('billing-accounts')) {
      registerResources(subscriptionaiportalResources);
    }

    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    await seedPgr39Data(client, env.seed);
  });

  afterAll(async () => {
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('같은 객체 재등록은 허용하고 같은 이름의 다른 객체는 거부한다', () => {
    expect(() => registerResources(subscriptionaiportalResources)).not.toThrow();
    for (const def of subscriptionaiportalResources) {
      expect(getResource(def.name)).toBe(def);
      expect(() => registerResources([{ ...def }])).toThrow(/이미 등록된 자원 이름/);
    }
  });

  it('ⓐ 도메인 지도 29·30·31절 테이블 집합과 등록 테이블 집합이 정확히 일치한다', () => {
    const domainMapPath = path.resolve('docs/design/pg-rebuild/01_domain_map.md');
    const content = fs.readFileSync(domainMapPath, 'utf8');

    const sections = content.split(/^##\s+/m);
    const targetSections = sections.filter((s) => /^(29|30|31)\./.test(s));

    const domainMapTables: string[] = [];
    for (const sec of targetSections) {
      const match = sec.match(/- 테이블:\s*([^\n]+)/);
      if (match) {
        const rawItems = match[1].split(',');
        for (const raw of rawItems) {
          const cleaned = raw.replace(/[`.]/g, '').trim();
          if (cleaned) domainMapTables.push(cleaned);
        }
      }
    }

    const OMITTED_TABLES: string[] = []; // 제외된 테이블 없음
    const registeredTables = subscriptionaiportalResources.map((r) => r.table);
    const registeredNames = subscriptionaiportalResources.map((r) => r.name);

    expect(new Set(registeredNames).size).toBe(registeredNames.length);
    expect(subscriptionaiportalResources.length).toBe(24);

    const expectedSet = new Set([...registeredTables, ...OMITTED_TABLES]);
    expect(new Set(domainMapTables)).toEqual(expectedSet);

    for (const res of subscriptionaiportalResources) {
      expect(res.resourceType).toBe(res.table);
    }
  });

  it('ⓑ 모든 등록 자원의 대상 테이블이 DB에 실존한다', async () => {
    const res = await client.query(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'app'`
    );
    const dbTables = new Set(res.rows.map((r) => r.table_name));

    for (const r of subscriptionaiportalResources) {
      expect(dbTables.has(r.table)).toBe(true);
    }
  });

  it('ⓒ 스키마 및 옵션에 명시된 모든 열이 DB의 실제 열이다', async () => {
    const res = await client.query(
      `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'app'`
    );
    const tableColumns = new Map<string, Set<string>>();
    for (const row of res.rows) {
      if (!tableColumns.has(row.table_name)) {
        tableColumns.set(row.table_name, new Set());
      }
      tableColumns.get(row.table_name)!.add(row.column_name);
    }

    for (const r of subscriptionaiportalResources) {
      const cols = tableColumns.get(r.table);
      expect(cols).toBeDefined();

      if (r.createSchema) {
        for (const k of Object.keys(r.createSchema.shape)) {
          expect(cols!.has(k)).toBe(true);
        }
      }
      if (r.updateSchema) {
        for (const k of Object.keys(r.updateSchema.shape)) {
          expect(cols!.has(k)).toBe(true);
        }
      }
      for (const col of r.listColumns) {
        expect(cols!.has(col)).toBe(true);
      }
      if (r.filters) {
        for (const f of r.filters) {
          expect(cols!.has(f)).toBe(true);
        }
      }
      if (r.hiddenColumns) {
        for (const h of r.hiddenColumns) {
          expect(cols!.has(h)).toBe(true);
        }
      }
      if (r.statusColumn) {
        expect(cols!.has(r.statusColumn)).toBe(true);
      }
      if (r.docDateColumn) {
        expect(cols!.has(r.docDateColumn)).toBe(true);
      }
    }
  });

  it('ⓓ createSchema에 서버 공급 열이 존재하지 않는다', () => {
    for (const r of subscriptionaiportalResources) {
      for (const k of Object.keys(r.createSchema.shape)) {
        expect(SERVER_COLS.has(k)).toBe(false);
      }
    }
  });

  it('ⓔ readOnly가 아니면 테이블의 NOT NULL·기본값 없는 열(서버 공급 및 바이너리/배열 제외)이 createSchema 필수 키에 모두 있다', async () => {
    const res = await client.query(
      `SELECT table_name, column_name, data_type, is_nullable, column_default
       FROM information_schema.columns
       WHERE table_schema = 'app'`
    );

    const tableCols = new Map<string, any[]>();
    for (const row of res.rows) {
      if (!tableCols.has(row.table_name)) {
        tableCols.set(row.table_name, []);
      }
      tableCols.get(row.table_name)!.push(row);
    }

    for (const r of subscriptionaiportalResources) {
      if (r.readOnly) continue;

      const cols = tableCols.get(r.table) || [];
      const requiredDbCols = cols
        .filter(
          (c) =>
            c.is_nullable === 'NO' &&
            c.column_default === null &&
            !SERVER_COLS.has(c.column_name) &&
            c.data_type !== 'bytea' &&
            c.data_type !== 'ARRAY'
        )
        .map((c) => c.column_name);

      const schemaShape = r.createSchema.shape;
      for (const col of requiredDbCols) {
        expect(schemaShape).toHaveProperty(col);
        const field = schemaShape[col];
        expect(field.isOptional()).toBe(false);
      }
    }
  });

  it('ⓕ transitions 간선 집합이 도메인 지도 상태 정의와 일치하고 check 제약에 실존한다', async () => {
    const res = await client.query(
      `SELECT tc.table_name, cc.check_clause
       FROM information_schema.table_constraints tc
       JOIN information_schema.check_constraints cc ON tc.constraint_name = cc.constraint_name
       WHERE tc.table_schema = 'app'`
    );

    const statusCheckMap = new Map<string, string>();
    for (const row of res.rows) {
      if (row.check_clause.includes('status')) {
        statusCheckMap.set(row.table_name, row.check_clause);
      }
    }

    // 도메인 지도 상태 간선 정의
    const expectedTransitions: Record<string, Record<string, string[]>> = {
      subscription: {
        TRIAL: ['ACTIVE'],
        ACTIVE: ['PAST_DUE'],
        PAST_DUE: ['SUSPENDED'],
        SUSPENDED: ['CANCELLED', 'EXPIRED'],
      },
      payment: {
        PENDING: ['PAID', 'FAILED'],
        PAID: ['PARTIALLY_REFUNDED', 'REFUNDED'],
        FAILED: ['PARTIALLY_REFUNDED', 'REFUNDED'],
      },
      token_hold: {
        HELD: ['COMMITTED', 'RELEASED'],
      },
      token_refund_request: {
        REQUESTED: ['APPROVED', 'REJECTED'],
        APPROVED: ['PROCESSED'],
        REJECTED: ['PROCESSED'],
      },
      ai_interaction: {
        RECEIVED: ['REDACTED'],
        REDACTED: ['SENT'],
        SENT: ['COMPLETED', 'FAILED'],
      },
      portal_invite: {
        PENDING: ['ACCEPTED', 'EXPIRED', 'REVOKED'],
      },
      edi_document: {
        RECEIVED: ['VALIDATED'],
        QUEUED: ['VALIDATED'],
        VALIDATED: ['PROCESSED', 'ACKED', 'FAILED'],
      },
    };

    for (const [table, expected] of Object.entries(expectedTransitions)) {
      const def = subscriptionaiportalResources.find((r) => r.table === table);
      expect(def).toBeDefined();
      expect(def!.transitions).toEqual(expected);

      const checkClause = statusCheckMap.get(table);
      if (checkClause && checkClause.includes('ARRAY[')) {
        for (const [fromState, toStates] of Object.entries(expected)) {
          expect(checkClause).toContain(`'${fromState}'`);
          for (const s of toStates) {
            expect(checkClause).toContain(`'${s}'`);
          }
        }
      }
    }
  });

  it('ⓖ 모든 자원에 대해 실제 GET 목록을 호출하면 200을 반환한다', async () => {
    for (const r of subscriptionaiportalResources) {
      const req = makeReq({
        method: 'GET',
        url: `/api/v2/r/${r.name}`,
        token: tokenA,
        companyId: env.seed.companyAId,
      });

      const res = await getList(req, {
        params: Promise.resolve({ resource: r.name }),
      });

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json).toHaveProperty('rows');
      expect(Array.isArray(json.rows)).toBe(true);
    }
  });

  it('ⓗ hiddenColumns 패턴에 일치하는 열이 hiddenColumns에 빠짐없이 지정되어 있다', async () => {
    const res = await client.query(
      `SELECT table_name, column_name, data_type
       FROM information_schema.columns
       WHERE table_schema = 'app'`
    );

    let unprotectedCount = 0;
    const tableColMap = new Map<string, any[]>();
    for (const row of res.rows) {
      if (!tableColMap.has(row.table_name)) {
        tableColMap.set(row.table_name, []);
      }
      tableColMap.get(row.table_name)!.push(row);
    }

    for (const r of subscriptionaiportalResources) {
      const cols = tableColMap.get(r.table) || [];
      const hiddenSet = new Set(r.hiddenColumns || []);

      for (const c of cols) {
        const matchesName = HIDDEN_PATTERN.test(c.column_name);
        const matchesJsonPii =
          c.data_type === 'jsonb' && JSON_PII_PATTERN.test(c.column_name);

        if (matchesName || matchesJsonPii) {
          if (!hiddenSet.has(c.column_name)) {
            unprotectedCount++;
          }
        }
      }
    }

    expect(unprotectedCount).toBe(0);
  });
});
