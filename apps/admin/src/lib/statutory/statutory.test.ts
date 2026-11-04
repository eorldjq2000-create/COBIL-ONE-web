import { describe, it, expect, vi, beforeEach } from 'vitest';
import { validateStatutoryDraft } from './validation';
import { generateStatutoryPreview } from './preview';
import { publishStatutoryVersion, listStatutoryVersions } from './service';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  logAuditEvent: vi.fn().mockResolvedValue(true),
}));

describe('apps/admin statutory library', () => {
  describe('validateStatutoryDraft', () => {
    it('validates correct nps payload', () => {
      const res = validateStatutoryDraft({
        kind: 'nps',
        effective_from: '2027-01-01',
        source_url: 'https://law.go.kr',
        payload: {
          pensionRate: 0.05,
          pensionCap: 7000000,
          pensionFloor: 450000,
        },
      });

      expect(res.valid).toBe(true);
      expect(res.errors).toHaveLength(0);
    });

    it('rejects invalid rate out of range (> 0.2)', () => {
      const res = validateStatutoryDraft({
        kind: 'nps',
        effective_from: '2027-01-01',
        payload: {
          pensionRate: 0.25,
          pensionCap: 7000000,
          pensionFloor: 450000,
        },
      });

      expect(res.valid).toBe(false);
      expect(res.errors.some((e) => e.includes('payload.pensionRate'))).toBe(true);
    });

    it('rejects pensionCap <= pensionFloor', () => {
      const res = validateStatutoryDraft({
        kind: 'nps',
        effective_from: '2027-01-01',
        payload: {
          pensionRate: 0.05,
          pensionCap: 400000,
          pensionFloor: 500000,
        },
      });

      expect(res.valid).toBe(false);
      expect(res.errors.some((e) => e.includes('상한액은 하한액보다 커야 합니다'))).toBe(true);
    });

    it('rejects invalid date format', () => {
      const res = validateStatutoryDraft({
        kind: 'nhis',
        effective_from: '2027/01/01',
        payload: { healthRate: 0.04, longTermCareRate: 0.14 },
      });

      expect(res.valid).toBe(false);
      expect(res.errors.some((e) => e.includes('effective_from'))).toBe(true);
    });
  });

  describe('generateStatutoryPreview', () => {
    it('returns 5 sample salaries comparison with breakdown', () => {
      const items = generateStatutoryPreview('nps', {
        pensionRate: 0.05,
        pensionCap: 7000000,
        pensionFloor: 450000,
      });

      expect(items).toHaveLength(5);
      expect(items.map((i) => i.salary)).toEqual([2500000, 3000000, 4000000, 7000000, 10000000]);

      // With higher pension rate, proposed deduction > current deduction
      const sample3M = items.find((i) => i.salary === 3000000)!;
      expect(sample3M.proposedDeduction).toBeGreaterThan(sample3M.currentDeduction);
      expect(sample3M.diff).toBeGreaterThan(0);
      expect(sample3M.breakdown.nationalPension.proposed).toBe(150000); // 3M * 5%
    });
  });

  describe('publishStatutoryVersion & listStatutoryVersions', () => {
    const mockSession: any = {
      uid: 'admin_123',
      email: 'admin@cobil.kr',
    };

    it('rejects draft when document already exists (immutability rule)', async () => {
      const mockDb = {
        collection: vi.fn().mockReturnValue({
          doc: vi.fn().mockReturnValue({
            collection: vi.fn().mockReturnValue({
              doc: vi.fn().mockReturnValue({
                get: vi.fn().mockResolvedValue({ exists: true }),
              }),
            }),
          }),
        }),
      };

      const res = await publishStatutoryVersion(
        mockSession,
        {
          kind: 'min_wage',
          effective_from: '2026-01-01',
          payload: { hourlyWage: 10500 },
        },
        mockDb
      );

      expect(res.success).toBe(false);
      expect(res.status).toBe(409);
      expect(res.error).toContain('이미 발행되어 변경할 수 없습니다');
    });

    it('publishes new version with sha256 hash when not existing', async () => {
      const mockSet = vi.fn().mockResolvedValue({});
      const mockDb = {
        collection: vi.fn().mockReturnValue({
          doc: vi.fn().mockReturnValue({
            collection: vi.fn().mockReturnValue({
              doc: vi.fn().mockReturnValue({
                get: vi.fn().mockResolvedValue({ exists: false }),
                set: mockSet,
              }),
            }),
          }),
        }),
      };

      const res = await publishStatutoryVersion(
        mockSession,
        {
          kind: 'min_wage',
          effective_from: '2027-01-01',
          source_url: 'https://law.go.kr',
          payload: { hourlyWage: 10500 },
        },
        mockDb
      );

      expect(res.success).toBe(true);
      expect(res.version?.sha256).toBeDefined();
      expect(res.version?.published_by).toBe('admin@cobil.kr');
      expect(mockSet).toHaveBeenCalledWith(
        expect.objectContaining({
          effective_from: '2027-01-01',
          published_by: 'admin@cobil.kr',
        })
      );
    });
  });
});
