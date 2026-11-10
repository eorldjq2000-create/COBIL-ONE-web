import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  getAllResources, getResource, initDefaultResources, registerResources,
} from '../../src/server/resources';
import { bankbudgetpayrollResources } from '../../src/server/resources/domains/bank_budget_payroll';
import { groupwareserviceResources } from '../../src/server/resources/domains/groupware_service';
import { hrapprovalResources } from '../../src/server/resources/domains/hr_approval';
import { inventorylogisticsResources } from '../../src/server/resources/domains/inventory_logistics';
import { masterResources } from '../../src/server/resources/domains/master';
import { master2Resources } from '../../src/server/resources/domains/master2';
import { productionplanningResources } from '../../src/server/resources/domains/production_planning';
import { qualityfinanceResources } from '../../src/server/resources/domains/quality_finance';
import { salespurchaseResources } from '../../src/server/resources/domains/sales_purchase';
import { subscriptionaiportalResources, pgr8R4Resources } from '../../src/server/resources/domains/subscription_ai_portal';
import { GET as list } from '../../src/app/api/v2/r/[resource]/route';
import {
  cleanupTestDb, createTestToken, initTestDb, makeReq, type TestEnv,
} from './fixtures/pgr3_0_fixture';

const domains = [
  bankbudgetpayrollResources, groupwareserviceResources, hrapprovalResources,
  inventorylogisticsResources, masterResources, master2Resources,
  productionplanningResources, qualityfinanceResources, salespurchaseResources,
  subscriptionaiportalResources, pgr8R4Resources,
];
const expected = domains.flat();

// REPORT_PGR3-1.md의 party·item 제외는 master.ts 등록으로 해소된다.
// REPORT_PGR3-2~9.md의 등록 집합까지 합치면 2~31절의 제외 테이블은 없다.
const NOT_REGISTERED: string[] = [];

function domainSections() {
  const content = readFileSync('docs/design/pg-rebuild/01_domain_map.md', 'utf8');
  return content.split(/^##\s+/m).flatMap((section) => {
    const number = Number(section.match(/^(\d+)\./)?.[1]);
    if (number < 2 || number > 31 || !Number.isInteger(number)) return [];
    const tables = section.match(/^- 테이블:\s*([^\r\n]+)/m);
    expect(tables, `${number}절 테이블 목록`).not.toBeNull();
    return [{ number, tables: [...tables![1].matchAll(/`([a-z][a-z0-9_]*)`/g)]
      .map((match) => match[1]) }];
  });
}

describe('PGR3-Z2 등록부 통합', () => {
  it('같은 배열을 두 번 등록해도 원래 객체와 등록 수를 유지한다', () => {
    const before = getAllResources();
    expect(() => {
      registerResources(masterResources);
      registerResources(masterResources);
    }).not.toThrow();
    expect(getAllResources()).toEqual(before);
    for (const def of masterResources) expect(getResource(def.name)).toBe(def);
  });

  it('같은 이름의 다른 객체는 내용이 같아도 거부하고 원본을 유지한다', () => {
    const original = masterResources[0];
    const before = getAllResources();
    expect(() => registerResources([{ ...original }])).toThrow(/이미 등록된 자원 이름/);
    expect(getResource(original.name)).toBe(original);
    expect(getAllResources()).toEqual(before);
  });

  it('index import만으로 파일 이름 순서의 전체 도메인을 이름 중복 없이 등록한다', () => {
    expect(expected).toHaveLength(238);
    expect(new Set(expected.map((def) => def.name)).size).toBe(expected.length);
    const registered = getAllResources();
    expect(registered).toHaveLength(expected.length);
    expected.forEach((def, index) => expect(registered[index], def.name).toBe(def));
    expect(() => initDefaultResources()).not.toThrow();
    expect(getAllResources()).toEqual(registered);
  });

  it('같은 테이블을 쓰는 두 자원이 없다', () => {
    const tables = expected.map((def) => def.table);
    const duplicates = tables.filter((table, index) => tables.indexOf(table) !== index);
    expect(duplicates).toEqual([]);
  });

  it('2~31절 전체 테이블 대비 미등록 목록을 NOT_REGISTERED로 고정한다', () => {
    const sections = domainSections();
    expect(sections.map((section) => section.number))
      .toEqual(Array.from({ length: 30 }, (_, index) => index + 2));
    const mapped = new Set(sections.flatMap((section) => section.tables));
    const registered = new Set(getAllResources().map((def) => def.table));
    expect([...mapped].filter((table) => !registered.has(table)).sort())
      .toEqual(NOT_REGISTERED);
    // 새 부서 자원(departments)이 1절 표(org_unit)를 정당하게 등록했으므로 2~31절 밖 등록 목록에 포함
    expect([...registered].filter((table) => !mapped.has(table)).sort())
      .toEqual(['download_log', 'org_unit', 'privacy_request', 'support_access']);
  });

  it('29절의 등록 자원 13개는 모두 readOnly다', () => {
    const tables = domainSections().find((section) => section.number === 29)!.tables;
    expect(tables).toHaveLength(13);
    for (const table of tables) {
      const resource = getAllResources().find((def) => def.table === table);
      expect(resource, table).toBeDefined();
      expect(resource?.readOnly, table).toBe(true);
    }
  });
});

describe('PGR3-Z2 모든 등록 자원의 실제 목록 API', () => {
  let env: TestEnv;
  let token: string;
  beforeAll(async () => {
    env = await initTestDb('pgr3_z_registry');
    // 기본 시드는 B회사에 업무 행을 넣지 않고 멤버십과 회사 범위 권한만 부여한다.
    token = await createTestToken(env.seed.userBId);
  });
  afterAll(async () => { await cleanupTestDb(env?.testDbName); });

  it('빈 회사의 모든 자원 GET 목록이 200과 빈 rows를 반환한다', async () => {
    const registered = getAllResources();
    expect(registered).toHaveLength(expected.length);
    for (const def of registered) {
      const response = await list(makeReq({
        method: 'GET', url: `/api/v2/r/${def.name}`,
        token, companyId: env.seed.companyBId,
      }), { params: Promise.resolve({ resource: def.name }) });
      expect(response.status, def.name).toBe(200);
      expect((await response.json()).rows, def.name).toEqual([]);
    }
  });
});
