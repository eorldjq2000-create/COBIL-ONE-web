import { describe, it, expect } from 'vitest';
import {
  getBucketInfo,
  getBucketDocId,
  checkBucketsInTx,
} from './rateLimitFirestore';
import { createStrictTx } from '@/lib/billing/testing/strictTx';

describe('rateLimitFirestore', () => {
  it('does not contain raw key in document ID', () => {
    const rawKey = 'drv:link:abc123secret:ip:192.168.1.100';
    const nowMs = 1700000000000;
    const docId = getBucketDocId(rawKey, 60, nowMs);

    expect(docId).not.toContain('drv:link');
    expect(docId).not.toContain('192.168.1.100');
    expect(docId).not.toContain('abc123secret');
    expect(docId).toMatch(/^[0-9a-f]{32}_\d+$/);
  });

  it('sets expires_at to window end plus 1 day (86400 seconds)', () => {
    const windowSec = 60;
    const nowMs = 1000 * 1000; // 1,000,000 ms = 1000s
    const { windowStartSec, expiresAt } = getBucketInfo('test:key', windowSec, nowMs);

    const expectedWindowStartSec = Math.floor(1000 / 60) * 60; // 960
    expect(windowStartSec).toBe(expectedWindowStartSec);

    const expectedWindowEndSec = expectedWindowStartSec + windowSec; // 1020
    const expectedExpiresSec = expectedWindowEndSec + 86400; // 87420
    expect(expiresAt.getTime()).toBe(expectedExpiresSec * 1000);
  });

  it('window boundary: 1ms before window end uses same doc, after window end uses new doc', () => {
    const windowSec = 60;
    const windowMs = windowSec * 1000; // 60,000 ms
    const baseWindowStart = 60000; // 60s
    const beforeEndMs = baseWindowStart + windowMs - 1; // 119,999 ms (1ms before end)
    const afterEndMs = baseWindowStart + windowMs; // 120,000 ms (new window)

    const docBefore = getBucketDocId('key:boundary', windowSec, beforeEndMs);
    const docStart = getBucketDocId('key:boundary', windowSec, baseWindowStart);
    const docAfter = getBucketDocId('key:boundary', windowSec, afterEndMs);

    expect(docBefore).toBe(docStart);
    expect(docAfter).not.toBe(docStart);
  });

  it('allows all keys and executes reads then writes within strict transaction', async () => {
    const store = new Map<string, any>();
    const underlyingTx = {
      get: async (ref: any) => ({
        exists: store.has(ref.path),
        data: () => store.get(ref.path) || {},
      }),
      set: (ref: any, data: any) => {
        store.set(ref.path, data);
      },
    };

    let capturedStrictTx: any = null;
    const mockDb = {
      collection: (colName: string) => ({
        doc: (docId: string) => ({ path: `${colName}/${docId}` }),
      }),
      runTransaction: async (cb: any) => {
        capturedStrictTx = createStrictTx(underlyingTx);
        return cb(capturedStrictTx);
      },
    };

    const keys = [
      { key: 'key1', limit: 5, windowSec: 60 },
      { key: 'key2', limit: 10, windowSec: 60 },
    ];

    const res = await checkBucketsInTx(mockDb, keys, 1000000, { jitter: 0 });
    expect(res.ok).toBe(true);
    expect(capturedStrictTx.getWrites().length).toBe(2);
    expect(capturedStrictTx.getHasWritten()).toBe(true);
  });

  it('rejects with 0 writes if any key in the bundle is at or exceeds limit', async () => {
    const store = new Map<string, any>();
    // Pre-populate key2 at limit
    const key2Info = getBucketInfo('key2', 60, 1000000);
    store.set(`RateLimitBuckets/${key2Info.docId}`, { count: 3 });

    const underlyingTx = {
      get: async (ref: any) => ({
        exists: store.has(ref.path),
        data: () => store.get(ref.path) || {},
      }),
      set: (ref: any, data: any) => {
        store.set(ref.path, data);
      },
    };

    let capturedStrictTx: any = null;
    const mockDb = {
      collection: (colName: string) => ({
        doc: (docId: string) => ({ path: `${colName}/${docId}` }),
      }),
      runTransaction: async (cb: any) => {
        capturedStrictTx = createStrictTx(underlyingTx);
        return cb(capturedStrictTx);
      },
    };

    const keys = [
      { key: 'key1', limit: 5, windowSec: 60 },
      { key: 'key2', limit: 3, windowSec: 60 }, // already at 3!
    ];

    const res = await checkBucketsInTx(mockDb, keys, 1000000, { jitter: 0 });
    expect(res.ok).toBe(false);
    if (!res.ok && res.code === 'RATE_LIMITED') {
      expect(res.code).toBe('RATE_LIMITED');
      expect(res.key).toBe('key2');
    } else {
      expect.fail('Expected RATE_LIMITED result');
    }
    // Strict transaction writes must be 0!
    expect(capturedStrictTx.getWrites().length).toBe(0);
    expect(capturedStrictTx.getHasWritten()).toBe(false);
  });

  it('returns RATE_LIMIT_BUSY when transaction throws aborted/contention error', async () => {
    const mockDb = {
      collection: (colName: string) => ({
        doc: (docId: string) => ({ path: `${colName}/${docId}` }),
      }),
      runTransaction: async () => {
        const abortedErr: any = new Error('10 ABORTED: Transaction contention exhausted');
        abortedErr.code = 10;
        throw abortedErr;
      },
    };

    const res = await checkBucketsInTx(
      mockDb,
      [{ key: 'k', limit: 5, windowSec: 60 }],
      1000000,
      { jitter: 0 }
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('RATE_LIMIT_BUSY');
    }
  });

  it('throws non-aborted error without converting to BUSY (permission/network)', async () => {
    const mockDb = {
      collection: (colName: string) => ({
        doc: (docId: string) => ({ path: `${colName}/${docId}` }),
      }),
      runTransaction: async () => {
        const permErr: any = new Error('7 PERMISSION_DENIED: Access denied');
        permErr.code = 7;
        throw permErr;
      },
    };

    await expect(
      checkBucketsInTx(
        mockDb,
        [{ key: 'k', limit: 5, windowSec: 60 }],
        1000000,
        { jitter: 0 }
      )
    ).rejects.toThrow('7 PERMISSION_DENIED');
  });
});
