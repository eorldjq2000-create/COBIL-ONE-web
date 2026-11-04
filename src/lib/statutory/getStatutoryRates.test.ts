import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  getStatutoryRates,
  clearStatutoryRatesCache,
  getBundledFallback,
} from './getStatutoryRates';
import { calculateDeductions } from '@/lib/insuranceCalculator';

describe('getStatutoryRates (SPEC §3)', () => {
  beforeEach(() => {
    clearStatutoryRatesCache();
    vi.restoreAllMocks();
  });

  it('returns bundled fallbacks when Firestore is empty or unconfigured', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const nps = await getStatutoryRates('nps', '2026-03-01', null);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('[STATUTORY_FALLBACK] Using bundled fallback for nps on 2026-03-01')
    );
    expect(nps.pensionRate).toBe(0.0475);
    expect(nps.pensionCap).toBe(6370000);
    expect(nps.pensionFloor).toBe(400000);

    const nhis = await getStatutoryRates('nhis', '2026-03-01', null);
    expect(nhis.healthRate).toBe(0.03595);
    expect(nhis.longTermCareRate).toBe(0.1314);

    const ei = await getStatutoryRates('ei', '2026-03-01', null);
    expect(ei.workerRate).toBe(0.009);
    expect(ei.employerStabilizationRate).toBe(0.0025);

    const minWage = await getStatutoryRates('min_wage', '2026-03-01', null);
    expect(minWage.hourlyWage).toBe(10030);
  });

  it('returns correct bundled rates for 2025 vs 2026 date boundaries', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    const rates2025 = await getStatutoryRates('nps', '2025-12-31', null);
    expect(rates2025.pensionRate).toBe(0.045);

    clearStatutoryRatesCache();
    const rates2026H1 = await getStatutoryRates('nps', '2026-01-01', null);
    expect(rates2026H1.pensionRate).toBe(0.0475);
    expect(rates2026H1.pensionCap).toBe(6370000);

    clearStatutoryRatesCache();
    const rates2026H2 = await getStatutoryRates('nps', '2026-07-01', null);
    expect(rates2026H2.pensionCap).toBe(6590000);
  });

  it('caches results in memory for subsequent requests within TTL', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const first = await getStatutoryRates('ei', '2026-02-01', null);
    expect(warnSpy).toHaveBeenCalledTimes(1);

    const second = await getStatutoryRates('ei', '2026-02-01', null);
    expect(second).toEqual(first);
    expect(warnSpy).toHaveBeenCalledTimes(1); // 캐시 히트로 추가 로그 없음
  });

  it('queries Firestore for version <= target date when db is provided', async () => {
    const mockDoc = {
      data: () => ({
        effective_from: '2026-01-01',
        payload: { pensionRate: 0.05, pensionCap: 7000000, pensionFloor: 450000 },
        published_by: 'admin@cobil.kr',
        published_at: '2026-01-01T00:00:00Z',
        sha256: 'abc123mock',
      }),
    };

    const mockDb = {
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue({
          collection: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnThis(),
            orderBy: vi.fn().mockReturnThis(),
            limit: vi.fn().mockReturnThis(),
            get: vi.fn().mockResolvedValue({
              empty: false,
              docs: [mockDoc],
            }),
          }),
        }),
      }),
    };

    const res = await getStatutoryRates('nps', '2026-02-15', mockDb);
    expect(res.pensionRate).toBe(0.05);
    expect(res.pensionCap).toBe(7000000);
  });

  it('falls back to bundled values when Firestore query throws error', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const faultyDb = {
      collection: () => {
        throw new Error('NETWORK_TIMEOUT');
      },
    };

    const res = await getStatutoryRates('nps', '2026-03-01', faultyDb);
    expect(res.pensionRate).toBe(0.0475);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('[STATUTORY_FALLBACK] Firestore read failed for nps on 2026-03-01')
    );
  });

  it('guarantees 0 calculation drift with bundled defaults in insuranceCalculator', () => {
    const bundledNps = getBundledFallback('nps', '2026-03-10');
    const bundledNhis = getBundledFallback('nhis', '2026-03-10');
    const bundledEi = getBundledFallback('ei', '2026-03-10');

    expect(bundledNps.pensionRate).toBe(0.0475);
    expect(bundledNhis.healthRate).toBe(0.03595);
    expect(bundledNhis.longTermCareRate).toBe(0.1314);
    expect(bundledEi.workerRate).toBe(0.009);

    const calc = calculateDeductions(3000000, '2026-03-10');
    expect(calc.nationalPension).toBe(142500);
    expect(calc.healthInsurance).toBe(107850);
    expect(calc.longTermCare).toBe(14170);
    expect(calc.employmentInsuranceWorker).toBe(27000);
  });
});
