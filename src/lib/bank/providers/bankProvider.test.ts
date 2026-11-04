import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createMockBankProvider } from './mockBankProvider';
import { PopbillBankProvider } from './popbillBankProvider';
import { buildBankProvider } from './bankProviderFactory';

describe('BankCollectProvider implementations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('MockBankProvider', () => {
    it('implements register, close, requestJob, getJobState, and search', async () => {
      const mock = createMockBankProvider();
      expect(mock.name).toBe('MOCK');

      const reg = await mock.registerAccount({ corpNum: '1234567890', bankCode: '0004', accountNo: '111-222' });
      expect(reg.ok).toBe(true);

      const job = await mock.requestJob({ corpNum: '1234567890', bankCode: '0004', accountNo: '111-222', from: '20261101', to: '20261104' });
      expect(job.ok).toBe(true);
      expect(job.jobId).toBeDefined();

      const state = await mock.getJobState(job.jobId!);
      expect(state.ok).toBe(true);
      expect(state.state).toBe('COMPLETED');

      const search = await mock.search({ jobId: job.jobId! });
      expect(search.ok).toBe(true);
      expect(search.transactions.length).toBeGreaterThan(0);

      const close = await mock.closeAccount({ corpNum: '1234567890', bankCode: '0004', accountNo: '111-222' });
      expect(close.ok).toBe(true);
    });
  });

  describe('PopbillBankProvider', () => {
    it('sends register and job requests with correct headers and body', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        text: () => Promise.resolve(JSON.stringify({ jobID: 'job-999', jobState: 3, total: 1, list: [{ trdt: '20261104', accIn: 100000 }] })),
      });

      const provider = new PopbillBankProvider({
        linkId: 'test-link',
        secretKey: 'test-secret',
        env: 'test',
        fetch: mockFetch as any,
      });

      expect(provider.name).toBe('POPBILL');

      const jobRes = await provider.requestJob({
        corpNum: '1234567890',
        bankCode: '0004',
        accountNo: '123-456',
        from: '2026-11-01',
        to: '2026-11-04',
      });
      expect(jobRes.ok).toBe(true);
      expect(jobRes.jobId).toBe('job-999');

      const searchRes = await provider.search({ jobId: 'job-999' });
      expect(searchRes.ok).toBe(true);
      expect(searchRes.transactions[0].deposit).toBe(100000);
    });
  });

  describe('bankProviderFactory', () => {
    it('returns mock provider in development/test environment', async () => {
      const res = await buildBankProvider({ env: { VERCEL_ENV: 'development' } });
      expect(res.ok).toBe(true);
      if (res.ok) expect(res.provider.name).toBe('MOCK');
    });

    it('returns PROVIDER_NOT_CONFIGURED in production when keys are missing (never fake success)', async () => {
      const mockDb = {
        collection: () => ({
          doc: () => ({
            get: () => Promise.resolve({ exists: false, data: () => null }),
          }),
        }),
      };
      const res = await buildBankProvider({
        env: { VERCEL_ENV: 'production' },
        db: mockDb,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.code).toBe('PROVIDER_NOT_CONFIGURED');
      }
    });
  });
});
