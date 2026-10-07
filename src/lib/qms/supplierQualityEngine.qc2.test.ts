import { describe, it, expect, vi, beforeEach } from 'vitest';
import { gradeFromCounts, evaluateSupplierQuality, evaluateAllSuppliers } from './supplierQualityEngine';
import { getAdminDb } from '@/lib/firebase-admin';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
}));

describe('supplierQualityEngine QC2', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('gradeFromCounts boundaries', () => {
    it('returns grade A for 2 inspections with 0 failures (< 3 inspections)', () => {
      const res = gradeFromCounts(2, 2);
      expect(res.qualityGrade).toBe('A');
      expect(res.orderBlockRecommended).toBe(false);
      expect(res.notes).toContain('데이터 부족');
    });

    it('returns grade C for 2 inspections with 1 failure (< 3 inspections)', () => {
      const res = gradeFromCounts(2, 1);
      expect(res.qualityGrade).toBe('C');
      expect(res.orderBlockRecommended).toBe(false);
      expect(res.notes).toContain('불합격 이력 있음');
    });

    it('returns grade D and orderBlockRecommended for 3 inspections with 1 failure (66.7% < 90%)', () => {
      const res = gradeFromCounts(3, 2);
      expect(res.qualityGrade).toBe('D');
      expect(res.orderBlockRecommended).toBe(true);
      expect(res.passRatePercent).toBe(66.7);
    });

    it('returns grade B for 95.0% pass rate (>= 95% and < 98%)', () => {
      const res = gradeFromCounts(20, 19);
      expect(res.qualityGrade).toBe('B');
      expect(res.passRatePercent).toBe(95);
      expect(res.orderBlockRecommended).toBe(false);
    });

    it('returns grade C for 90.0% pass rate (>= 90% and < 95%)', () => {
      const res = gradeFromCounts(10, 9);
      expect(res.qualityGrade).toBe('C');
      expect(res.passRatePercent).toBe(90);
      expect(res.orderBlockRecommended).toBe(false);
    });

    it('returns grade A for 98.0% or higher pass rate', () => {
      const res = gradeFromCounts(50, 49);
      expect(res.qualityGrade).toBe('A');
      expect(res.passRatePercent).toBe(98);
      expect(res.orderBlockRecommended).toBe(false);
    });
  });

  describe('evaluateSupplierQuality', () => {
    it('throws error with status 400 when supplierId is empty', async () => {
      await expect(
        evaluateSupplierQuality({ company_code: 'TEST_CO', supplierId: '' })
      ).rejects.toMatchObject({ status: 400 });
    });

    it('sets supplierName = supplierId when client document does not exist', async () => {
      const mockInspDocs = [
        {
          data: () => ({
            status: 'COMPLETED',
            lot: { supplier_id: 'SUP-NONE' },
            judgment: 'PASS',
          }),
        },
      ];

      const mockInspQuery = {
        where: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        get: vi.fn().mockResolvedValue({ docs: mockInspDocs }),
      };

      const mockClientDoc = {
        get: vi.fn().mockResolvedValue({ exists: false }),
      };

      const mockAdminDb = {
        collection: vi.fn((colName: string) => ({
          doc: vi.fn(() => {
            if (colName === 'Companies') {
              return {
                collection: vi.fn((subCol: string) => {
                  if (subCol === 'Clients') {
                    return { doc: vi.fn(() => mockClientDoc) };
                  }
                  if (subCol === 'qms_inspection_results') {
                    return mockInspQuery;
                  }
                  return {};
                }),
              };
            }
            return {};
          }),
        })),
      };

      (getAdminDb as any).mockReturnValue(mockAdminDb);

      const report = await evaluateSupplierQuality({
        company_code: 'TEST_CO',
        supplierId: 'SUP-NONE',
      });

      expect(report.supplierId).toBe('SUP-NONE');
      expect(report.supplierName).toBe('SUP-NONE');
      expect(report.supplierName).not.toBe('공급사');
      expect(report.totalInspections).toBe(1);
      expect(report.passedInspections).toBe(1);
    });
  });

  describe('evaluateAllSuppliers', () => {
    it('groups 2 suppliers separately, counts unassigned, queries inspections once and calls getAll once', async () => {
      const inspDocs = [
        { data: () => ({ status: 'COMPLETED', lot: { supplier_id: 'SUP-A' }, judgment: 'PASS' }) },
        { data: () => ({ status: 'COMPLETED', item: { supplier_id: 'SUP-A' }, judgment: 'FAIL' }) },
        { data: () => ({ status: 'COMPLETED', lot: { supplier_id: 'SUP-B' }, judgment: 'PASS' }) },
        { data: () => ({ status: 'COMPLETED', judgment: 'PASS' }) },
        { data: () => ({ status: 'CANCELLED', lot: { supplier_id: 'SUP-A' }, judgment: 'PASS' }) },
      ];

      const mockInspGet = vi.fn().mockResolvedValue({ docs: inspDocs });
      const mockGetAll = vi.fn().mockResolvedValue([
        { id: 'SUP-A', exists: true, data: () => ({ client_name: '에이공급사' }) },
        { id: 'SUP-B', exists: false, data: () => null },
      ]);

      const mockAdminDb = {
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({
            collection: vi.fn((subCol: string) => {
              if (subCol === 'qms_inspection_results') {
                return {
                  where: vi.fn().mockReturnThis(),
                  limit: vi.fn().mockReturnThis(),
                  get: mockInspGet,
                };
              }
              if (subCol === 'Clients') {
                return {
                  doc: vi.fn((id: string) => ({ id, path: `Clients/${id}` })),
                };
              }
              return {};
            }),
          })),
        })),
        getAll: mockGetAll,
      };

      (getAdminDb as any).mockReturnValue(mockAdminDb);

      const result = await evaluateAllSuppliers({ company_code: 'TEST_CO' });

      expect(mockInspGet).toHaveBeenCalledTimes(1);
      expect(mockGetAll).toHaveBeenCalledTimes(1);
      expect(result.sampledInspections).toBe(5);
      expect(result.unassignedCount).toBe(1);
      expect(result.suppliers).toHaveLength(2);

      const supA = result.suppliers.find((s) => s.supplierId === 'SUP-A');
      const supB = result.suppliers.find((s) => s.supplierId === 'SUP-B');

      expect(supA).toBeDefined();
      expect(supA?.supplierName).toBe('에이공급사');
      expect(supA?.totalInspections).toBe(2);
      expect(supA?.passedInspections).toBe(1);
      expect(supA?.failedInspections).toBe(1);
      expect(supA?.passRatePercent).toBe(50);

      expect(supB).toBeDefined();
      expect(supB?.supplierName).toBe('SUP-B');
      expect(supB?.totalInspections).toBe(1);
      expect(supB?.passedInspections).toBe(1);
      expect(supB?.failedInspections).toBe(0);
      expect(supB?.passRatePercent).toBe(100);

      expect(result.suppliers[0].supplierId).toBe('SUP-A');
      expect(result.suppliers[1].supplierId).toBe('SUP-B');
    });
  });
});
