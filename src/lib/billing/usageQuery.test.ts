import { describe, it, expect } from 'vitest';
import { loadUsageSince } from './usageQuery';
import { Timestamp } from 'firebase-admin/firestore';

describe('usageQuery', () => {
  it('loads writes, downloads, and AI calls since from date', async () => {
    const from = new Date('2026-10-06T15:00:00Z');
    
    const db: any = {
      collection: (col: string) => ({
        doc: () => ({
          collection: (sub: string) => {
            if (sub === 'BillingUsage') {
              return {
                doc: () => ({
                  get: async () => ({
                    exists: true,
                    data: () => ({
                      last_write: { at: Timestamp.fromDate(new Date('2026-10-06T16:00:00Z')), path: '/api/a', uid: 'u1', module: 'core' },
                      last_download: { at: Timestamp.fromDate(new Date('2026-10-05T16:00:00Z')), path: '/api/b', uid: 'u2' }, // before from, should be ignored
                      modules: {
                        sales: { at: Timestamp.fromDate(new Date('2026-10-06T17:00:00Z')), kind: 'WRITE', uid: 'u3', path: '/api/sales' },
                        core: { at: Timestamp.fromDate(new Date('2026-10-06T18:00:00Z')), kind: 'DOWNLOAD', uid: 'u4', path: '/api/export' }
                      }
                    })
                  })
                })
              };
            }
            if (sub === 'CoinTransactions') {
              return {
                where: () => ({
                  limit: () => ({
                    get: async () => ({
                      docs: [
                        { data: () => ({ type: 'USAGE' }) },
                        { data: () => ({ type: 'PURCHASE' }) }
                      ],
                      size: 2
                    })
                  })
                })
              };
            }
            return { doc: () => ({ get: async () => ({ exists: false }) }) };
          }
        })
      })
    };

    const res = await loadUsageSince(db, 'c1', from);
    expect(res.writes.length).toBe(2); // last_write and sales
    expect(res.downloads.length).toBe(1); // core DOWNLOAD
    expect(res.aiCalls).toBe(1); // Only 'USAGE'
  });
});
