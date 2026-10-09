import { describe, it, expect, vi } from 'vitest';
import {
  getSqmPoPolicy,
  decideSqmGuard,
  DEFAULT_SQM_PO_POLICY,
  isValidSqmPoPolicy,
} from './procurementPolicy';

describe('procurementPolicy', () => {
  describe('isValidSqmPoPolicy', () => {
    it('validates supported policies', () => {
      expect(isValidSqmPoPolicy('WARN')).toBe(true);
      expect(isValidSqmPoPolicy('APPROVAL')).toBe(true);
      expect(isValidSqmPoPolicy('BLOCK')).toBe(true);
      expect(isValidSqmPoPolicy('OTHER')).toBe(false);
      expect(isValidSqmPoPolicy(null)).toBe(false);
    });
  });

  describe('getSqmPoPolicy', () => {
    it('returns DEFAULT_SQM_PO_POLICY if db or company_code is missing', async () => {
      expect(await getSqmPoPolicy(null, 'CC_TEST')).toBe(DEFAULT_SQM_PO_POLICY);
      expect(await getSqmPoPolicy({} as any, '')).toBe(DEFAULT_SQM_PO_POLICY);
    });

    it('returns DEFAULT_SQM_PO_POLICY if config document does not exist', async () => {
      const mockDb = {
        collection: vi.fn().mockReturnValue({
          doc: vi.fn().mockReturnValue({
            collection: vi.fn().mockReturnValue({
              doc: vi.fn().mockReturnValue({
                get: vi.fn().mockResolvedValue({ exists: false }),
              }),
            }),
          }),
        }),
      };
      const res = await getSqmPoPolicy(mockDb, 'CC_TEST');
      expect(res).toBe(DEFAULT_SQM_PO_POLICY);
    });

    it('returns stored policy value if valid (WARN, APPROVAL, BLOCK)', async () => {
      for (const policy of ['WARN', 'APPROVAL', 'BLOCK'] as const) {
        const mockDb = {
          collection: vi.fn().mockReturnValue({
            doc: vi.fn().mockReturnValue({
              collection: vi.fn().mockReturnValue({
                doc: vi.fn().mockReturnValue({
                  get: vi.fn().mockResolvedValue({
                    exists: true,
                    data: () => ({ sqm_po_policy: policy }),
                  }),
                }),
              }),
            }),
          }),
        };
        const res = await getSqmPoPolicy(mockDb, 'CC_TEST');
        expect(res).toBe(policy);
      }
    });

    it('returns DEFAULT_SQM_PO_POLICY if stored value is invalid', async () => {
      const mockDb = {
        collection: vi.fn().mockReturnValue({
          doc: vi.fn().mockReturnValue({
            collection: vi.fn().mockReturnValue({
              doc: vi.fn().mockReturnValue({
                get: vi.fn().mockResolvedValue({
                  exists: true,
                  data: () => ({ sqm_po_policy: 'UNKNOWN_VAL' }),
                }),
              }),
            }),
          }),
        }),
      };
      const res = await getSqmPoPolicy(mockDb, 'CC_TEST');
      expect(res).toBe(DEFAULT_SQM_PO_POLICY);
    });

    it('returns DEFAULT_SQM_PO_POLICY if db throws error', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const mockDb = {
        collection: vi.fn().mockReturnValue({
          doc: vi.fn().mockReturnValue({
            collection: vi.fn().mockReturnValue({
              doc: vi.fn().mockReturnValue({
                get: vi.fn().mockRejectedValue(new Error('DB connection failure')),
              }),
            }),
          }),
        }),
      };
      const res = await getSqmPoPolicy(mockDb, 'CC_TEST');
      expect(res).toBe(DEFAULT_SQM_PO_POLICY);
      consoleSpy.mockRestore();
    });
  });

  describe('decideSqmGuard', () => {
    it('1. poBlocked: true with custom reason -> BLOCK with custom reason (policy WARN)', () => {
      const result = decideSqmGuard({
        policy: 'WARN',
        poBlocked: true,
        blockReason: '수기 차단 사유',
      });
      expect(result).toEqual({
        action: 'BLOCK',
        reason: '수기 차단 사유',
      });
    });

    it('2. poBlocked: true without reason -> BLOCK with default reason (policy APPROVAL)', () => {
      const result = decideSqmGuard({
        policy: 'APPROVAL',
        poBlocked: true,
      });
      expect(result).toEqual({
        action: 'BLOCK',
        reason: '발주 차단 지정 공급사',
      });
    });

    it('3. poBlocked: true + orderBlockRecommended: true (policy BLOCK) -> BLOCK due to poBlocked', () => {
      const result = decideSqmGuard({
        policy: 'BLOCK',
        poBlocked: true,
        orderBlockRecommended: true,
      });
      expect(result).toEqual({
        action: 'BLOCK',
        reason: '발주 차단 지정 공급사',
      });
    });

    it('4. orderBlockRecommended: true + policy: BLOCK -> BLOCK', () => {
      const result = decideSqmGuard({
        policy: 'BLOCK',
        orderBlockRecommended: true,
      });
      expect(result).toEqual({
        action: 'BLOCK',
        reason: '품질 기준 미달 공급사',
      });
    });

    it('5. orderBlockRecommended: true + policy: APPROVAL -> FLAG', () => {
      const result = decideSqmGuard({
        policy: 'APPROVAL',
        orderBlockRecommended: true,
        blockReason: '불량률 25% 초과',
      });
      expect(result).toEqual({
        action: 'FLAG',
        reason: '불량률 25% 초과',
      });
    });

    it('6. orderBlockRecommended: true + policy: WARN -> FLAG', () => {
      const result = decideSqmGuard({
        policy: 'WARN',
        orderBlockRecommended: true,
      });
      expect(result).toEqual({
        action: 'FLAG',
        reason: '품질 기준 미달 공급사',
      });
    });

    it('7. normal supplier (not blocked, not recommended) -> NONE', () => {
      const result = decideSqmGuard({
        policy: 'BLOCK',
        poBlocked: false,
        orderBlockRecommended: false,
      });
      expect(result).toEqual({
        action: 'NONE',
        reason: null,
      });
    });

    it('8. invalid policy value defaults to APPROVAL -> orderBlockRecommended gives FLAG', () => {
      const result = decideSqmGuard({
        policy: 'INVALID_POLICY' as any,
        orderBlockRecommended: true,
      });
      expect(result).toEqual({
        action: 'FLAG',
        reason: '품질 기준 미달 공급사',
      });
    });
  });
});
