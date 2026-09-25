import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Timestamp, FieldValue } from 'firebase-admin/firestore';
import { generateWORMHash, logWORMEvent, stripUndefined, WORMLogInput } from './wormLogger';

function assertNoUndefined(obj: any): void {
  if (obj === undefined) {
    throw new Error('Encountered undefined value');
  }
  if (obj !== null && typeof obj === 'object') {
    for (const [key, value] of Object.entries(obj)) {
      if (value === undefined) {
        throw new Error(`Encountered undefined field: ${key}`);
      }
      assertNoUndefined(value);
    }
  }
}

const mockAdd = vi.fn();
const mockOrderBy = vi.fn();
const mockLimit = vi.fn();
const mockGet = vi.fn();

vi.mock('@/lib/firebaseAdmin', () => ({
  db: {
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn(() => ({
          orderBy: mockOrderBy,
          add: mockAdd,
        })),
      })),
    })),
  },
}));

describe('wormLogger - stripUndefined and logWORMEvent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGet.mockResolvedValue({
      empty: false,
      docs: [{ data: () => ({ worm_hash: 'prev-worm-hash-123' }) }],
    });
    mockLimit.mockReturnValue({ get: mockGet });
    mockOrderBy.mockReturnValue({ limit: mockLimit });
    mockAdd.mockImplementation(async (data: any) => {
      assertNoUndefined(data);
      return { id: 'generated-doc-id' };
    });
  });

  it('1. reason 및 중첩 객체에 undefined가 있어도 add()에 undefined 없이 전달되고 성공', async () => {
    const input: WORMLogInput = {
      company_code: 'TEST_CO',
      operator_uid: 'user_123',
      actionType: 'UPDATE',
      targetModule: 'JournalEntries',
      targetId: 'j-entry-1',
      reason: undefined,
      before_state: {
        status: 'DRAFT',
        nestedUndefined: undefined,
      },
      after_state: {
        status: 'POSTED',
      },
    };

    const result = await logWORMEvent(input);
    expect(result.logId).toBe('generated-doc-id');
    expect(result.wormHash).toBeDefined();

    expect(mockAdd).toHaveBeenCalledTimes(1);
    const addedData = mockAdd.mock.calls[0][0];

    // mockAdd 내부에서 assertNoUndefined 검증을 통과해야 함
    expect('reason' in addedData).toBe(false);
    expect('nestedUndefined' in addedData.before_state).toBe(false);
    expect(addedData.before_state.status).toBe('DRAFT');
    expect(addedData.after_state.status).toBe('POSTED');
  });

  it('2. 목 add()가 undefined 포함 시 throw할 때 stripUndefined 미적용 시 예외 발생 검증', async () => {
    const faultyData = { target: 'test', reason: undefined };
    expect(() => assertNoUndefined(faultyData)).toThrow('Encountered undefined field: reason');
  });

  it('3. 같은 입력이면 해시가 undefined 제거 전후로 같다', () => {
    const prevHash = '0000000000000000000000000000000000000000000000000000000000000000';
    const timestamp = '2026-09-26T03:30:00.000Z';

    const rawPayload = {
      actionType: 'UPDATE',
      targetModule: 'JournalEntries',
      targetId: 'j-entry-1',
      reason: undefined,
      before_state: {
        status: 'DRAFT',
        dummyUndefined: undefined,
      },
      after_state: {
        status: 'POSTED',
      },
    };

    const cleanPayload = stripUndefined(rawPayload);
    const hashFromRaw = generateWORMHash(prevHash, rawPayload, timestamp);
    const hashFromClean = generateWORMHash(prevHash, cleanPayload, timestamp);

    expect(hashFromRaw).toBe(hashFromClean);
  });

  it('4. stripUndefined 함수 배열 및 기본형 값 유지 검증', () => {
    expect(stripUndefined(null)).toBe(null);
    expect(stripUndefined('text')).toBe('text');
    expect(stripUndefined(123)).toBe(123);
    const complex = {
      a: 1,
      b: undefined,
      list: [{ x: 10, y: undefined }, { z: 20 }],
    };
    expect(stripUndefined(complex)).toEqual({
      a: 1,
      list: [{ x: 10 }, { z: 20 }],
    });
  });

  it('5. Timestamp, Date, FieldValue 인스턴스 보존 및 plain object 내 undefined 제거', () => {
    const t = Timestamp.now();
    const d = new Date(0);
    const f = FieldValue.serverTimestamp();
    const input = {
      a: undefined,
      t,
      d,
      f,
      n: { x: undefined, y: 1 },
    };
    const res = stripUndefined(input);
    expect(res).toEqual({
      t,
      d,
      f,
      n: { y: 1 },
    });
    expect('a' in res).toBe(false);
    expect('x' in res.n).toBe(false);
    expect(res.t).toBeInstanceOf(Timestamp);
    expect(res.t).toBe(t);
    expect(res.d).toBeInstanceOf(Date);
    expect(res.d).toBe(d);
    expect(res.f).toBe(f);
  });
});
