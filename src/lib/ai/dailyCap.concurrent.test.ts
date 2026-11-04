import { describe, expect, it } from 'vitest';
import { assertDailyAiCap, settleDailyAiCap, rollbackDailyAiCap, getAiUsageDocId } from './dailyCap';
import { createStrictTx } from '@/lib/billing/testing/strictTx';

class ConcurrentMockDb {
  public docs = new Map<string, any>();
  private txQueue = Promise.resolve();

  constructor(initialDocs: Record<string, any> = {}) {
    for (const [k, v] of Object.entries(initialDocs)) {
      this.docs.set(k, JSON.parse(JSON.stringify(v)));
    }
  }

  getDoc(path: string) {
    if (!this.docs.has(path)) return { exists: false, data: () => ({}) };
    return { exists: true, data: () => JSON.parse(JSON.stringify(this.docs.get(path))) };
  }

  setDoc(path: string, data: any, opts?: any) {
    const cur = opts?.merge && this.docs.has(path) ? this.docs.get(path) : {};
    this.docs.set(path, { ...cur, ...JSON.parse(JSON.stringify(data)) });
  }

  collection(colName: string) {
    return {
      doc: (docId: string) => {
        const docPath = `${colName}/${docId}`;
        return {
          path: docPath,
          collection: (subCol: string) => ({
            doc: (subId: string) => ({
              path: `${docPath}/${subCol}/${subId}`,
              get: async () => this.getDoc(`${docPath}/${subCol}/${subId}`),
            }),
          }),
          get: async () => this.getDoc(docPath),
        };
      },
    };
  }

  async runTransaction<T>(updateFn: (t: any) => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.txQueue = this.txQueue.then(async () => {
        try {
          const rawTx = {
            get: async (ref: any) => {
              if (ref && typeof ref.get === 'function') {
                return ref.get();
              }
              return this.getDoc(ref.path);
            },
            set: (ref: any, data: any, opts?: any) => {
              this.setDoc(ref.path, data, opts);
              return rawTx;
            },
          };
          const strictTx = createStrictTx(rawTx);
          const result = await updateFn(strictTx);
          resolve(result);
        } catch (err) {
          reject(err);
        }
      });
    });
  }
}

describe('dailyCap 원자적 동시성 및 strictTx 검증', () => {
  it('동시 10건 요청 시 한도(50토큰) 초과 누수 0건 (성공 5건, 거부 5건)', async () => {
    const db = new ConcurrentMockDb({
      'Companies/COMP_TX/Settings/ai_policy': { daily_token_cap_per_user: 50 },
    });

    const promises = Array.from({ length: 10 }, () =>
      assertDailyAiCap(db, 'COMP_TX', 'user-tx', 10)
    );

    const results = await Promise.all(promises);
    const successes = results.filter((r) => r.ok);
    const rejects = results.filter((r) => !r.ok);

    expect(successes.length).toBe(5);
    expect(rejects.length).toBe(5);

    const { docId } = getAiUsageDocId('COMP_TX', 'user-tx');
    const finalDoc = db.getDoc(`AiUsage/${docId}`);
    expect(finalDoc.exists).toBe(true);
    expect(finalDoc.data().tokens).toBe(50);
    expect(finalDoc.data().reserved_tokens).toBe(50);
  });

  it('정산(settlement): 예약 10토큰 중 실제 7토큰 소비 시 차액 3토큰 반환', async () => {
    const db = new ConcurrentMockDb({
      'Companies/COMP_TX/Settings/ai_policy': { daily_token_cap_per_user: 100 },
    });

    const res = await assertDailyAiCap(db, 'COMP_TX', 'user-settle', 10);
    expect(res.ok).toBe(true);

    const { docId } = getAiUsageDocId('COMP_TX', 'user-settle');
    expect(db.getDoc(`AiUsage/${docId}`).data().tokens).toBe(10);

    await res.settle!(7);

    const settledDoc = db.getDoc(`AiUsage/${docId}`).data();
    expect(settledDoc.tokens).toBe(7);
    expect(settledDoc.settled_tokens).toBe(7);
    expect(settledDoc.reserved_tokens).toBe(0);
  });

  it('롤백(rollback): AI 실패 시 예약 토큰 100% 반환', async () => {
    const db = new ConcurrentMockDb({
      'Companies/COMP_TX/Settings/ai_policy': { daily_token_cap_per_user: 100 },
    });

    const res = await assertDailyAiCap(db, 'COMP_TX', 'user-rb', 15);
    expect(res.ok).toBe(true);

    const { docId } = getAiUsageDocId('COMP_TX', 'user-rb');
    expect(db.getDoc(`AiUsage/${docId}`).data().tokens).toBe(15);

    await res.rollback!();

    const rolledBackDoc = db.getDoc(`AiUsage/${docId}`).data();
    expect(rolledBackDoc.tokens).toBe(0);
    expect(rolledBackDoc.reserved_tokens).toBe(0);
  });

  it('트랜잭션 중 정책 읽기 실패 시 429 AI_POLICY_UNAVAILABLE fail-closed', async () => {
    const db = new ConcurrentMockDb();
    db.collection = () => ({
      doc: () => ({
        path: 'dummy',
        collection: () => ({
          doc: () => ({
            path: 'dummy-policy',
            get: async () => { throw new Error('Policy DB Read Error'); },
          }),
        }),
        get: async () => ({ exists: false, data: () => ({}) }),
      }),
    });

    const res = await assertDailyAiCap(db, 'COMP_ERR', 'user-err', 10);
    expect(res.ok).toBe(false);
    expect(res.error).toBe('AI_POLICY_UNAVAILABLE');
    expect(res.status).toBe(429);
  });
});
