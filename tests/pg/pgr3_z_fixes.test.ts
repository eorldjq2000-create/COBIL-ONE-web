import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { getResource, registerResources } from '../../src/server/resources';
import { quoteIdent } from '../../src/server/resources/sql';
import { groupwareBoardResources } from '../../src/server/resources/domains/groupware_service_board';
import { tradeResources } from '../../src/server/resources/domains/sales_purchase_trade';
import { hrEducationExitResources } from '../../src/server/resources/domains/hr_approval_hr3';
import { master2CrmResources } from '../../src/server/resources/domains/master2_crm';
import { parcelResources } from '../../src/server/resources/domains/inventory_logistics_parcel';
import { GET as list, POST as create } from '../../src/app/api/v2/r/[resource]/route';
import { GET as get, PATCH as patch } from '../../src/app/api/v2/r/[resource]/[id]/route';
import { api } from './fixtures/pgr3_8_helper';
import {
  adminConfig, cleanupTestDb, createTestToken, initTestDb, makeReq, type TestEnv,
} from './fixtures/pgr3_0_fixture';

const hiddenCases = [
  ['trade-documents', 'trade_document', 'extracted_fields', { contact: 'trade-private' }],
  ['severance-pays', 'severance_pay', 'calculation_base_json', { account: 'pay-private' }],
  ['crm-leads', 'crm_lead', 'normalized_email', 'lead-private@example.test'],
] as const;
const editCases = [
  ['calendar-events', 'calendar_event', 'TENTATIVE', { title: 'changed' }],
  ['freight-costs', 'freight_cost', 'ESTIMATED', { cost_type: 'changed' }],
] as const;

describe('PGR3-Z2 CX5 검수 보정', () => {
  let env: TestEnv;
  let client: Client;
  let token: string;
  const ids: Record<string, string> = {};

  async function insert(table: string, row: Record<string, unknown>): Promise<string> {
    const data = { id: randomUUID(), company_id: env.seed.companyAId, ...row };
    const columns = Object.keys(data).map(quoteIdent).join(', ');
    const params = Object.keys(data).map((_, index) => `$${index + 1}`).join(', ');
    await client.query(`INSERT INTO app.${quoteIdent(table)} (${columns}) VALUES (${params})`,
      Object.values(data));
    return data.id;
  }

  async function state(table: string) {
    const rows = await client.query(`SELECT * FROM app.${quoteIdent(table)} ORDER BY id`);
    const events = await client.query(`SELECT
      (SELECT count(*) FROM app.audit_event) AS audit,
      (SELECT count(*) FROM app.outbox_event) AS outbox`);
    return { rows: rows.rows, events: events.rows };
  }

  function request(method: string, resource: string, id?: string, body?: unknown) {
    return makeReq({ method, url: `/api/v2/r/${resource}${id ? `/${id}` : ''}`,
      token, companyId: env.seed.companyAId, body });
  }

  beforeAll(async () => {
    for (const defs of [groupwareBoardResources, tradeResources,
      hrEducationExitResources, master2CrmResources, parcelResources]) {
      const registered = defs.map((def) => getResource(def.name));
      if (registered.every((def) => def === null)) registerResources(defs);
      else defs.forEach((def, index) => expect(registered[index], def.name).toBe(def));
    }
    env = await initTestDb('pgr3_z_fixes');
    token = await createTestToken(env.seed.userAId);
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    const calendar = {
      organizer_id: env.seed.memberAId, title: 'original',
      starts_at: '2026-11-07T09:00:00+09:00', ends_at: '2026-11-07T10:00:00+09:00',
      visibility: 'PRIVATE',
    };
    ids['calendar-events'] = await insert('calendar_event', { ...calendar, status: 'CONFIRMED' });
    ids['calendar-events-initial'] = await insert('calendar_event', calendar);
    ids.shipment = await insert('shipment', { document_no: 'SHP-Z-001' });
    const freight = {
      shipment_id: ids.shipment, amount_krw: '1000', cost_type: 'original',
    };
    ids['freight-costs'] = await insert('freight_cost', { ...freight, status: 'CONFIRMED' });
    ids['freight-costs-initial'] = await insert('freight_cost', freight);
    ids.meetings = await insert('meeting', {
      calendar_event_id: ids['calendar-events'], title: 'original', minutes: 'original',
    });
    ids['trade-documents'] = await insert('trade_document', {
      document_no: 'TD-Z-001', trade_type: 'IMPORT', document_type: 'INVOICE',
      extracted_fields: hiddenCases[0][3], source_hash: Buffer.from('opaque'),
    });
    ids.employee = await insert('employee', {
      employee_no: 'EMP-Z', name: 'fixture', hired_on: '2020-01-01',
    });
    ids.resignation = await insert('resignation', {
      document_no: 'RS-Z-001', employee_id: ids.employee,
      requested_on: '2026-10-01', expected_last_day: '2026-10-31', status: 'APPROVED',
    });
    ids['severance-pays'] = await insert('severance_pay', {
      resignation_id: ids.resignation, employee_id: ids.employee,
      calculation_base_json: hiddenCases[1][3], service_days: 365,
      average_wage_krw: '100000', severance_amount_krw: '1000000', net_severance_krw: '900000',
    });
    ids['crm-leads'] = await insert('crm_lead', {
      lead_no: 'LEAD-Z', name: 'fixture', normalized_email: hiddenCases[2][3],
    });
  });
  afterAll(async () => {
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  it.each(editCases)('%s의 CONFIRMED PATCH는 409이고 업무·감사·outbox 쓰기가 없다',
    async (resource, table, _initial, changes) => {
      const before = await state(table);
      const id = ids[resource];
      const response = await patch(request('PATCH', resource, id, { row_version: 1, ...changes }),
        { params: Promise.resolve({ resource, id }) });
      expect(response.status).toBe(409);
      expect((await response.json()).error.code).toBe('NOT_EDITABLE');
      expect(await state(table)).toEqual(before);
    });

  it.each(editCases)('%s(%s)의 첫 상태 %s에서는 PATCH를 허용한다',
    async (resource, _table, initial, changes) => {
      const id = ids[`${resource}-initial`];
      const response = await patch(request('PATCH', resource, id, { row_version: 1, ...changes }),
        { params: Promise.resolve({ resource, id }) });
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ id, status: initial, row_version: '2', ...changes });
    });

  it.each(['POST', 'PATCH'])('meetings %s 허용 후 API로 FINALIZED가 되면 수정과 추가 쓰기를 거부한다', async (method) => {
    const resource = 'meetings';
    const id = ids.meetings;
    const body = { title: 'changed', minutes: 'changed', ...(method === 'PATCH' ? { row_version: 1 } : {}) };
    const response = method === 'POST'
      ? await create(request(method, resource, undefined, body), { params: Promise.resolve({ resource }) })
      : await patch(request(method, resource, id, body), { params: Promise.resolve({ resource, id }) });
    expect(response.status).toBe(method === 'POST' ? 201 : 200);
    const saved = await response.json();
    expect(saved).toMatchObject({ title: 'changed', minutes: 'changed', status: 'SCHEDULED' });
    const opts = { token, companyId: env.seed.companyAId, id: saved.id };
    for (const [from, to] of [['SCHEDULED', 'IN_PROGRESS'], ['IN_PROGRESS', 'FINALIZED']]) {
      const moved = await api.transition(resource, { ...opts, body: { from, to } });
      expect(moved.status).toBe(200);
      expect(moved.body.status).toBe(to);
    }
    const before = await state('meeting');
    const current = await api.get(resource, opts);
    const rejected = await api.patch(resource, {
      ...opts, body: { row_version: Number(current.body.row_version), title: 'forbidden' },
    });
    expect(rejected.status).toBe(409);
    expect(rejected.body.error.code).toBe('NOT_EDITABLE');
    expect(getResource(resource)?.cancellable).toBe(false);
    expect(await state('meeting')).toEqual(before);
  });

  it.each(hiddenCases)('%s(%s) 단건·목록에서 %s 열을 숨기고 DB 원문을 보존한다',
    async (resource, table, column, value) => {
      const id = ids[resource];
      const stored = await client.query(
        `SELECT ${quoteIdent(column)} AS value FROM app.${quoteIdent(table)} WHERE id = $1`, [id]);
      expect(stored.rows[0].value).toEqual(value);
      const single = await get(request('GET', resource, id), { params: Promise.resolve({ resource, id }) });
      expect(single.status).toBe(200);
      const row = await single.json();
      expect(row.id).toBe(id);
      expect(row).not.toHaveProperty(column);
      const response = await list(request('GET', resource), { params: Promise.resolve({ resource }) });
      expect(response.status).toBe(200);
      const listed = (await response.json()).rows.find((entry: { id: string }) => entry.id === id);
      expect(listed).toBeDefined();
      expect(listed).not.toHaveProperty(column);
      if (resource === 'trade-documents') {
        expect(row).not.toHaveProperty('source_hash');
        expect(listed).not.toHaveProperty('source_hash');
      }
    });
});
