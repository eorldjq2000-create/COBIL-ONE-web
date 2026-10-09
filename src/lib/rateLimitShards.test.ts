import { describe, it, expect } from 'vitest';
import {
  getCompanyDayShardDocId,
  getCompanyDayStartEpochSec,
  readCompanyDayShards,
  incrementRandomShard,
} from './rateLimitShards';

describe('rateLimitShards', () => {
  it('does not contain raw company code in shard document ID', () => {
    const cc = 'COMPANY_TOP_SECRET_CODE';
    const dayKst = '2026-10-09';
    const docId = getCompanyDayShardDocId(cc, dayKst, 3);

    expect(docId).not.toContain(cc);
    expect(docId).toMatch(/^[0-9a-f]{32}_\d+_s3$/);
  });

  it('keeps shard index strictly within 0..9', () => {
    const cc = 'COMP_A';
    const dayKst = '2026-10-09';

    for (let i = 0; i < 10; i++) {
      const docId = getCompanyDayShardDocId(cc, dayKst, i);
      expect(docId.endsWith(`_s${i}`)).toBe(true);
    }
  });

  it('calculates company day start epoch second for KST', () => {
    const epochSec = getCompanyDayStartEpochSec('2026-10-09');
    const expected = Math.floor(new Date('2026-10-09T00:00:00+09:00').getTime() / 1000);
    expect(epochSec).toBe(expected);
  });

  it('sums all 10 shards in readCompanyDayShards', async () => {
    const cc = 'COMP_TEST';
    const dayKst = '2026-10-09';
    const shardCounts = [2, 5, 0, 10, 3, 1, 4, 8, 2, 7]; // sum = 42

    const mockDb = {
      collection: (colName: string) => ({
        doc: (docId: string) => ({
          path: `${colName}/${docId}`,
          get: async () => {
            const match = docId.match(/_s(\d+)$/);
            const idx = match ? Number(match[1]) : 0;
            return {
              exists: true,
              data: () => ({ count: shardCounts[idx] }),
            };
          },
        }),
      }),
    };

    const total = await readCompanyDayShards(mockDb, cc, dayKst);
    expect(total).toBe(42);
  });

  it('increments selected shard using FieldValue.increment(1) and merge: true', async () => {
    const cc = 'COMP_INCR';
    const dayKst = '2026-10-09';
    let targetDocId = '';
    let targetPayload: any = null;
    let targetOptions: any = null;

    const mockDb = {
      collection: (colName: string) => ({
        doc: (docId: string) => ({
          path: `${colName}/${docId}`,
          set: async (payload: any, options: any) => {
            targetDocId = docId;
            targetPayload = payload;
            targetOptions = options;
          },
        }),
      }),
    };

    // With rand returning 0.7 -> shard 7
    await incrementRandomShard(mockDb, cc, dayKst, () => 0.7);

    expect(targetDocId.endsWith('_s7')).toBe(true);
    expect(targetOptions).toEqual({ merge: true });
    expect(targetPayload.count).toBeDefined();
    expect(targetPayload.expires_at).toBeInstanceOf(Date);
  });
});
