import { describe, expect, it } from 'vitest';
import { getResource } from '../../src/server/resources';

const NEED: Record<string, string[]> = {
  'ehs-inspections': ['result'],
  'quality-inspections': ['created_at', 'defect_count', 'notes'],
  'approval-instances': ['created_at'],
  'service-tickets': ['warranty_contract_id', 'updated_at'],
  'purchase-orders': ['created_at', 'branch_id'],
  'quality-claims': ['source_doc_id', 'created_at'],
  'sales-returns': ['created_at'],
  'sales-orders': ['created_at'],
  'edi-documents': ['attempt_count'],
  'warehouses': ['branch_id'],
  'shipments': ['created_at'],
};

describe('PGR133 화면이 읽는 열이 목록에 있다', () => {
  for (const [name, cols] of Object.entries(NEED)) {
    it(name, () => {
      const def = getResource(name);
      expect(def, name).toBeTruthy();
      for (const c of cols) expect(def!.listColumns, `${name}.${c}`).toContain(c);
      expect(def!.listColumns.length, name).toBeLessThanOrEqual(10);
    });
  }
});
