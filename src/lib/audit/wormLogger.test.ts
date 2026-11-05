import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Timestamp, FieldValue } from 'firebase-admin/firestore';
import { generateWORMHash, logWORMEvent, stripUndefined, WORMLogInput } from './wormLogger';

function assertNoUndefined(obj: any): void {
  if (obj === undefined) throw new Error('Encountered undefined value');
  if (obj !== null && typeof obj === 'object') {
    for (const [key, value] of Object.entries(obj)) {
      if (value === undefined) throw new Error(`Encountered undefined field: ${key}`);
      assertNoUndefined(value);
    }
  }
}

let hasWritten = false, headDocState: any, lastLogDocState: any;
const setCalls: Array<{ ref: any; data: any }> = [];
const mockHeadRef = { id: 'head', path: 'WORM_Chain/head' };
const mockNewLogRef = { id: 'generated-doc-id', path: 'WORM_Audit_Logs/generated-doc-id' };

const mockTx = {
  get: vi.fn(async (target: any) => {
    if (hasWritten) throw new Error('Firestore transactions require all reads before writes.');
    return target === mockHeadRef ? headDocState : lastLogDocState;
  }),
  set: vi.fn((ref: any, data: any) => {
    hasWritten = true;
    assertNoUndefined(data);
    setCalls.push({ ref, data });
  }),
};

vi.mock('@/lib/firebaseAdmin', () => ({
  db: {
    runTransaction: vi.fn(async (cb: (t: any) => Promise<any>) => cb(mockTx)),
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn((colName: string) => {
          if (colName === 'WORM_Chain') return { doc: vi.fn(() => mockHeadRef) };
          return { doc: vi.fn(() => mockNewLogRef), orderBy: vi.fn(() => ({ limit: vi.fn(() => ({ _q: 'LAST_LOG' })) })) };
        }),
      })),
    })),
  },
}));

describe('wormLogger - stripUndefined and logWORMEvent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hasWritten = false;
    setCalls.length = 0;
    headDocState = { exists: false, data: () => ({}) };
    lastLogDocState = { empty: false, docs: [{ data: () => ({ worm_hash: 'prev-worm-hash-123' }) }] };
  });

  it('1. reason 및 중첩 객체에 undefined가 있어도 set()에 undefined 없이 전달되고 성공', async () => {
    const input: WORMLogInput = {
      company_code: 'TEST_CO', operator_uid: 'user_123', actionType: 'UPDATE', targetModule: 'JournalEntries',
      targetId: 'j-entry-1', reason: undefined, before_state: { status: 'DRAFT', nestedUndefined: undefined },
      after_state: { status: 'POSTED' },
    };
    const result = await logWORMEvent(input);
    expect(result.logId).toBe('generated-doc-id');
    expect(result.wormHash).toBeDefined();
    expect(mockTx.set).toHaveBeenCalledTimes(2);
    const addedData = setCalls.find((c) => c.ref === mockNewLogRef)?.data;
    expect(addedData).toBeDefined();
    expect('reason' in addedData).toBe(false);
    expect('nestedUndefined' in addedData.before_state).toBe(false);
    expect(addedData.before_state.status).toBe('DRAFT');
    expect(addedData.after_state.status).toBe('POSTED');
  });

  it('2. 목 set()이 undefined 포함 시 throw할 때 stripUndefined 미적용 시 예외 발생 검증', async () => {
    expect(() => assertNoUndefined({ target: 'test', reason: undefined })).toThrow('Encountered undefined field: reason');
  });

  it('3. 같은 입력이면 해시가 undefined 제거 전후로 같다', () => {
    const prevHash = '0000000000000000000000000000000000000000000000000000000000000000';
    const timestamp = '2026-09-26T03:30:00.000Z';
    const rawPayload = {
      actionType: 'UPDATE', targetModule: 'JournalEntries', targetId: 'j-entry-1', reason: undefined,
      before_state: { status: 'DRAFT', dummyUndefined: undefined }, after_state: { status: 'POSTED' },
    };
    const cleanPayload = stripUndefined(rawPayload);
    expect(generateWORMHash(prevHash, rawPayload, timestamp)).toBe(generateWORMHash(prevHash, cleanPayload, timestamp));
  });

  it('4. stripUndefined 함수 배열 및 기본형 값 유지 검증', () => {
    expect(stripUndefined(null)).toBe(null);
    expect(stripUndefined('text')).toBe('text');
    expect(stripUndefined(123)).toBe(123);
    expect(stripUndefined({ a: 1, b: undefined, list: [{ x: 10, y: undefined }, { z: 20 }] })).toEqual({ a: 1, list: [{ x: 10 }, { z: 20 }] });
  });

  it('5. Timestamp, Date, FieldValue 인스턴스 보존 및 plain object 내 undefined 제거', () => {
    const t = Timestamp.now(), d = new Date(0), f = FieldValue.serverTimestamp();
    const res = stripUndefined({ a: undefined, t, d, f, n: { x: undefined, y: 1 } });
    expect(res).toEqual({ t, d, f, n: { y: 1 } });
    expect('a' in res).toBe(false);
    expect('x' in res.n).toBe(false);
    expect(res.t).toBe(t);
    expect(res.d).toBe(d);
    expect(res.f).toBe(f);
  });

  it('6. head 없음 → 기존 마지막 로그 해시를 previous_hash 로 및 head 갱신', async () => {
    headDocState = { exists: false, data: () => ({}) };
    lastLogDocState = { empty: false, docs: [{ data: () => ({ worm_hash: 'last-logged-hash-abc' }) }] };
    const res = await logWORMEvent({ company_code: 'TEST_CO', operator_uid: 'user_123', actionType: 'CREATE', targetModule: 'Items', targetId: 'item-1' });
    const logData = setCalls.find((c) => c.ref === mockNewLogRef)?.data;
    const headData = setCalls.find((c) => c.ref === mockHeadRef)?.data;
    expect(logData.previous_hash).toBe('last-logged-hash-abc');
    expect(headData.last_hash).toBe(res.wormHash);
    expect(headData.last_log_id).toBe('generated-doc-id');
  });

  it('7. head 있음 → head.last_hash 를 previous_hash 로 사용 및 head 갱신', async () => {
    headDocState = { exists: true, data: () => ({ last_hash: 'head-prev-hash-xyz' }) };
    const res = await logWORMEvent({ company_code: 'TEST_CO', operator_uid: 'user_123', actionType: 'CREATE', targetModule: 'Items', targetId: 'item-1' });
    const logData = setCalls.find((c) => c.ref === mockNewLogRef)?.data;
    const headData = setCalls.find((c) => c.ref === mockHeadRef)?.data;
    expect(logData.previous_hash).toBe('head-prev-hash-xyz');
    expect(headData.last_hash).toBe(res.wormHash);
    expect(headData.last_log_id).toBe('generated-doc-id');
  });

  it('8. 트랜잭션 목이 쓰기 뒤 get 이면 throw 검증', async () => {
    hasWritten = true;
    await expect(mockTx.get(mockHeadRef)).rejects.toThrow('Firestore transactions require all reads before writes.');
  });

  it('9. tx 인자 전달 시 db.runTransaction 없이 전달된 tx에서 원자적 읽기/쓰기 수행', async () => {
    headDocState = { exists: true, data: () => ({ last_hash: 'custom-tx-prev-hash' }) };
    let customTxWritten = false;
    const customTx = {
      get: vi.fn(async () => {
        if (customTxWritten) throw new Error('Firestore transactions require all reads before writes.');
        return headDocState;
      }),
      set: vi.fn(() => {
        customTxWritten = true;
      }),
    };
    const res = await logWORMEvent(
      { company_code: 'TEST_CO', operator_uid: 'user_123', actionType: 'CREATE', targetModule: 'Items', targetId: 'item-1' },
      customTx
    );
    expect(res.logId).toBe('generated-doc-id');
    expect(res.wormHash).toBeDefined();
    expect(customTx.get).toHaveBeenCalledTimes(1);
    expect(customTx.set).toHaveBeenCalledTimes(2);
  });
});
