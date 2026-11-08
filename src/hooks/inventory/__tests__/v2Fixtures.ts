import { vi } from 'vitest';
import { getResource } from '@/server/resources';
import { jsonResponse } from '@/lib/v2/__tests__/fixtures';

export const ids = {
  company: '11111111-1111-4111-8111-111111111111',
  branch: '22222222-2222-4222-8222-222222222222',
  item: '33333333-3333-4333-8333-333333333333',
  order: '44444444-4444-4444-8444-444444444444',
  receipt: '55555555-5555-4555-8555-555555555555',
  warehouse: '66666666-6666-4666-8666-666666666666',
  party: '77777777-7777-4777-8777-777777777777',
  line: '88888888-8888-4888-8888-888888888888',
  location: '99999999-9999-4999-8999-999999999999',
  count: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  card: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  transaction: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  claim: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
};
export const identity = { memberships: [{
  companyId: ids.company, status: 'ACTIVE', validFrom: '2020-01-01', validTo: null,
}] };
export const item = { id: ids.item, sku: 'MAT-01', name: '정상 자재', base_uom_id: ids.line,
  tracking_type: 'LOT', safety_stock_qty: '2.5' };
export const order = { id: ids.order, document_no: 'PO-2026-001', supplier_id: ids.party,
  warehouse_id: ids.warehouse, order_date: '2026-11-01', expected_receipt_date: null,
  total_amount_krw: '3000', status: 'ISSUED' };
export const receipt = { id: ids.receipt, document_no: 'GR-2026-001', purchase_order_id: ids.order,
  received_on: '2026-11-02', status: 'PENDING_QC' };
export const warehouse = { id: ids.warehouse, code: 'WH-01', name: '실제 창고', warehouse_type: 'GENERAL', status: 'ACTIVE' };
export const location = { id: ids.location, warehouse_id: ids.warehouse, parent_id: null,
  code: 'A-01', name: '실제 위치', location_type: 'INTERNAL' };
export const balance = { id: ids.line, item_id: ids.item, warehouse_id: ids.warehouse,
  location_id: ids.location, lot_id: null, serial_id: null, on_hand: '1.25', reserved: '0', hold: '0' };

export function checkedRows(resource: string, rows: Record<string, unknown>[]) {
  const definition = getResource(resource);
  if (!definition) throw new Error(`Unknown fixture resource: ${resource}`);
  const columns = new Set(['id', 'row_version', 'status', ...definition.listColumns]);
  for (const row of rows) for (const key of Object.keys(row)) {
    if (!columns.has(key)) throw new Error(`Non-listColumns fixture: ${resource}.${key}`);
  }
  return rows;
}

export function resourceFetch(records: Record<string, Record<string, unknown>[]>) {
  for (const [resource, rows] of Object.entries(records)) checkedRows(resource, rows);
  return vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(String(input), 'https://test.local');
    if (init?.method !== 'GET') throw new Error(`Unexpected mutation: ${url.pathname}`);
    if (url.pathname === '/api/v2/me') return jsonResponse(identity);
    const resource = url.pathname.split('/').at(-1)!;
    if (!(resource in records)) throw new Error(`Unexpected resource: ${resource}`);
    const offset = Number(url.searchParams.get('offset'));
    const limit = Number(url.searchParams.get('limit'));
    return jsonResponse({ rows: records[resource].slice(offset, offset + limit), offset, limit });
  });
}
