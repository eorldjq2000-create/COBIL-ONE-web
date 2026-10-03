import { vi, type Mock } from 'vitest';

export interface InspectionMockFns {
  verifyUser: Mock;
  getAdminDb: Mock;
  checkViewPermission: Mock;
  checkWritePermission: Mock;
}

// inspections.qms*.test.ts 공용 목 구성 (원래 beforeEach 본문 — 동작 불변)
export function setupInspectionMocks(mocks: InspectionMockFns) {
  const mockTx = { get: vi.fn(), set: vi.fn(), update: vi.fn() };

  const mockInspDoc = {
    id: 'INSP-01',
    get: vi.fn().mockResolvedValue({ exists: false }),
    set: vi.fn().mockResolvedValue(undefined),
    update: vi.fn().mockResolvedValue(undefined),
  };

  const mockInspColl = {
    doc: vi.fn(() => mockInspDoc),
    where: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    get: vi.fn().mockResolvedValue({ empty: true, docs: [] }),
  };

  const mockSpecsColl = {
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    get: vi.fn().mockResolvedValue({ empty: true, docs: [] }),
    doc: vi.fn(() => ({
      id: 'SPEC-1',
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({
          id: 'SPEC-1',
          active: true,
          aql_level: 'II',
          aql_value: 2.5,
          items: [{ item_no: 1, name: '치수', type: 'NUMERIC', lower: 10, upper: 20 }],
        }),
      }),
    })),
  };

  mocks.getAdminDb.mockReturnValue({
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn((subCol: string) => {
          if (subCol === 'qms_specs') return mockSpecsColl;
          if (subCol === 'InventoryLots') {
            return { doc: vi.fn((id: string) => ({ id: id || 'LOT-1', path: `Companies/COMP-1/InventoryLots/${id || 'LOT-1'}` })) };
          }
          return mockInspColl;
        }),
      })),
    })),
    runTransaction: vi.fn(async (cb) => cb(mockTx)),
  });

  mocks.verifyUser.mockResolvedValue({
    status: 200,
    uid: 'user-qc',
    userData: { company_code: 'COMP-1', role: 'admin', user_name: 'Inspector' },
  });
  mocks.checkViewPermission.mockResolvedValue(true);
  mocks.checkWritePermission.mockResolvedValue(true);
  return { mockTx, mockInspDoc, mockInspColl, mockSpecsColl };
}
