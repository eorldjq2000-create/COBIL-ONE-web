import { describe, it, expect, vi } from 'vitest';
import { executeCrpCalculation, saveCrpSettings } from './crpService';

describe('CRP-1 Service: executeCrpCalculation & saveCrpSettings', () => {
  it('MPS 확정분과 진행중 지시를 취합하여 CRP 스냅샷을 생성하고 저장한다', async () => {
    const mockMpsDocs = [
      {
        id: 'MPS-1',
        data: () => ({
          item_code: 'BRACKET-A',
          scheduled_qty: 500,
          scheduled_date: '2026-11-04',
          status: 'CONFIRMED',
        }),
      },
    ];

    const mockOrderDocs = [
      {
        id: 'PO-1',
        data: () => ({
          product_code: 'BRACKET-A',
          quantity: 200,
          due_date: '2026-11-05',
          status: 'IN_PROGRESS',
        }),
      },
      {
        id: 'PO-COMPLETED',
        data: () => ({
          product_code: 'BRACKET-A',
          quantity: 999,
          status: 'COMPLETED', // 제외되어야 함
        }),
      },
    ];

    const mockRoutingDocs = [
      {
        id: 'R-1',
        data: () => ({
          item: 'BRACKET-A',
          stationName: '프레스',
          standard_hours: 0.05,
        }),
      },
    ];

    const mockEquipDocs = [
      {
        id: 'EQ-1',
        data: () => ({
          workcenter: '프레스',
        }),
      },
    ];

    const setMock = vi.fn().mockResolvedValue(undefined);
    const mockDb = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn((col: string) => {
            if (col === 'MpsPlans') {
              return {
                where: vi.fn(() => ({
                  limit: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: mockMpsDocs }) })),
                })),
              };
            }
            if (col === 'ProductionOrders') {
              return {
                limit: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: mockOrderDocs }) })),
              };
            }
            if (col === 'Routings') {
              return {
                limit: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: mockRoutingDocs }) })),
              };
            }
            if (col === 'Equipments') {
              return {
                limit: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: mockEquipDocs }) })),
              };
            }
            if (col === 'CrpSettings') {
              return {
                doc: vi.fn(() => ({
                  get: vi.fn().mockResolvedValue({ exists: false }),
                  set: setMock,
                })),
              };
            }
            if (col === 'CrpRuns') {
              return {
                doc: vi.fn(() => ({ set: setMock })),
              };
            }
            return { limit: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: [] }) })) };
          }),
        })),
      })),
    } as any;

    const snapshot = await executeCrpCalculation(mockDb, 'COMP-1', {
      startDate: '2026-11-02',
      endDate: '2026-11-08',
      bucketType: 'WEEK',
      utilizationRate: 85,
      uid: 'uid-admin',
    });

    expect(snapshot.id).toMatch(/^crp-run-/);
    expect(snapshot.heatmap.length).toBeGreaterThan(0);
    expect(setMock).toHaveBeenCalled();
  });

  it('CRP 설정 저장 검증', async () => {
    const setMock = vi.fn().mockResolvedValue(undefined);
    const mockDb = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            doc: vi.fn(() => ({
              get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ default_utilization_rate: 80 }) }),
              set: setMock,
            })),
          })),
        })),
      })),
    } as any;

    const res = await saveCrpSettings(mockDb, 'COMP-1', { default_utilization_rate: 90 });
    expect(res.default_utilization_rate).toBe(90);
    expect(setMock).toHaveBeenCalled();
  });
});
