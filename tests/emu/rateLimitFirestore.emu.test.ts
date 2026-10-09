import { describe, it, expect, beforeAll } from 'vitest';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { checkBucketsInTx, getBucketDocId } from '@/lib/rateLimitFirestore';
import { incrementRandomShard, readCompanyDayShards } from '@/lib/rateLimitShards';

describe('rateLimitFirestore emulator integration tests', () => {
  let db: any;

  beforeAll(() => {
    const projectId = 'demo-cobil-ratelimit';
    process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
    process.env.GCLOUD_PROJECT = projectId;

    const app = getApps().length > 0
      ? getApp('ratelimit-emu')
      : initializeApp({ projectId }, 'ratelimit-emu');
    db = getFirestore(app);
  });

  it('30 concurrent requests -> exact allowed count and RATE_LIMIT_BUSY <= 2', async () => {
    const uniqueKey = `emu:test:concur:${Date.now()}`;
    const limit = 10;
    const windowSec = 60;
    const nowMs = 1700000000000;

    const tasks = Array.from({ length: 30 }, () =>
      checkBucketsInTx(db, [{ key: uniqueKey, limit, windowSec }], nowMs)
    );

    const results = await Promise.all(tasks);
    let okCount = 0;
    let busyCount = 0;
    let limitedCount = 0;

    for (const res of results) {
      if (res.ok) {
        okCount++;
      } else if (res.code === 'RATE_LIMIT_BUSY') {
        busyCount++;
      } else if (res.code === 'RATE_LIMITED') {
        limitedCount++;
      }
    }

    expect(okCount).toBe(limit);
    expect(busyCount).toBeLessThanOrEqual(2);
    expect(okCount + busyCount + limitedCount).toBe(30);
  });

  it('rejected bundle consumes 0 of preceding keys', async () => {
    const nowMs = 1700000000000;
    const key1 = `emu:test:bundle:k1:${Date.now()}`;
    const key2 = `emu:test:bundle:k2:${Date.now()}`;

    // Fill key2 to limit 1
    const prep = await checkBucketsInTx(db, [{ key: key2, limit: 1, windowSec: 60 }], nowMs);
    expect(prep.ok).toBe(true);

    // Request with [key1, key2] where key2 will be rejected
    const res = await checkBucketsInTx(
      db,
      [
        { key: key1, limit: 10, windowSec: 60 },
        { key: key2, limit: 1, windowSec: 60 },
      ],
      nowMs
    );

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('RATE_LIMITED');
    }

    // Verify key1 bucket doc does not exist
    const docId1 = getBucketDocId(key1, 60, nowMs);
    const snap1 = await db.collection('RateLimitBuckets').doc(docId1).get();
    expect(snap1.exists).toBe(false);
  });

  it('100 concurrent shard increments sum to exactly 100', async () => {
    const cc = `COMP_EMU_${Date.now()}`;
    const dayKst = '2026-10-09';

    const tasks = Array.from({ length: 100 }, () =>
      incrementRandomShard(db, cc, dayKst)
    );
    await Promise.all(tasks);

    const sum = await readCompanyDayShards(db, cc, dayKst);
    expect(sum).toBe(100);
  });
});
