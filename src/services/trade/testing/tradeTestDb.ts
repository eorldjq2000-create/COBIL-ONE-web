import { createMockFirestore, MockTransaction } from '@/services/tokens/tokenTestFirestore';
import { createStrictTx } from '@/lib/billing/testing/strictTx';

export interface TradeTestDb {
  db: any;
  seed(path: string, data: any): void;
  read(path: string): any | null;
  writes: string[];
  beforeNextTx(fn: () => void): void;
}

export function makeTradeTestDb(): TradeTestDb {
  const mockDb = createMockFirestore();
  const writes: string[] = [];
  let txQueue: Promise<void> = Promise.resolve();
  let nextBeforeTx: (() => void) | null = null;

  mockDb.runTransaction = async function runTx<T>(
    updateFn: (t: any) => Promise<T>
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      txQueue = txQueue.then(async () => {
        try {
          if (nextBeforeTx) {
            const hook = nextBeforeTx;
            nextBeforeTx = null;
            hook();
          }

          const innerTx = new MockTransaction(mockDb);
          const wrappedTx = {
            get: (refOrQuery: any) => innerTx.get(refOrQuery),
            getAll: (...refs: any[]) =>
              Promise.all(refs.map((r) => innerTx.get(r))),
            set: (ref: any, data: any, opts?: any) => {
              const ret = innerTx.set(ref, data, opts);
              writes.push(`set:${ref.path}`);
              return ret;
            },
            update: (ref: any, data: any) => {
              const ret = innerTx.update(ref, data);
              writes.push(`update:${ref.path}`);
              return ret;
            },
            delete: (ref: any) => {
              (mockDb as any).docs.delete(ref.path);
              writes.push(`delete:${ref.path}`);
              return innerTx;
            },
          };

          const strictTx = createStrictTx(wrappedTx);
          const result = await updateFn(strictTx);
          resolve(result);
        } catch (err) {
          reject(err);
        }
      });
    });
  };

  return {
    db: mockDb,
    seed(path: string, data: any): void {
      mockDb._setDoc(path, data);
    },
    read(path: string): any | null {
      const snap = mockDb._getDoc(path);
      return snap.exists ? snap.data() : null;
    },
    writes,
    beforeNextTx(fn: () => void): void {
      nextBeforeTx = fn;
    },
  };
}
