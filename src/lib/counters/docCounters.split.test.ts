import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readDocCounter, writeDocCounter, generateDocNumber } from './docCounters';
import { getAdminDb } from '@/lib/firebase-admin';
import { createStrictTx } from '@/lib/billing/testing/strictTx';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
}));

function mockDbWithDoc(resolveDoc: (id: string) => any, runTx?: any) {
  return {
    collection: vi.fn().mockReturnValue({
      doc: vi.fn().mockReturnValue({
        collection: vi.fn().mockReturnValue({ doc: vi.fn(resolveDoc) }),
      }),
    }),
    runTransaction: runTx,
  };
}

describe('docCounters.split - read/write separation tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const defaultDb = mockDbWithDoc(
      (id) => ({ id, path: id }),
      async (cb: any) => cb({
        get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }),
        set: vi.fn(),
      })
    );
    (getAdminDb as any).mockReturnValue(defaultDb);
  });

  describe('readDocCounter', () => {
    it('문서 없음/42 seq/소문자 prefix 및 strictTx 쓰기 0건 검증', async () => {
      const strictTx = createStrictTx({
        get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }),
      });
      const read = await readDocCounter(strictTx, {
        company_code: 'COMP_01', prefix: 'ti', date: new Date('2026-10-10T00:00:00Z'),
      });
      expect(read.nextSeq).toBe(1);
      expect(read.prefix).toBe('TI');
      expect(read.yearMonth).toBe('202610');
      expect(read.written).toBe(false);
      expect(strictTx.getWrites()).toHaveLength(0);
      expect(strictTx.getHasWritten()).toBe(false);

      const seq42Tx = createStrictTx({
        get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ current_seq: 42 }) }),
      });
      const read42 = await readDocCounter(seq42Tx, {
        company_code: 'COMP_01', prefix: 'TI', date: new Date('2026-10-10T00:00:00Z'),
      });
      expect(read42.nextSeq).toBe(43);
      expect(seq42Tx.getWrites()).toHaveLength(0);
    });
  });

  describe('writeDocCounter', () => {
    it('tx.set 1회 호출, get 0회, 중복 쓰기 방어 검증', () => {
      const underlyingTx = { get: vi.fn(), set: vi.fn() };
      const strictTx = createStrictTx(underlyingTx);
      const mockRef = { id: 'TI_202610' } as any;
      const read = { ref: mockRef, prefix: 'TI', yearMonth: '202610', nextSeq: 1, padding: 5, written: false };

      expect(writeDocCounter(strictTx, read)).toBe('TI-202610-00001');
      expect(read.written).toBe(true);
      expect(underlyingTx.get).not.toHaveBeenCalled();
      expect(underlyingTx.set).toHaveBeenCalledTimes(1);
      expect(underlyingTx.set).toHaveBeenCalledWith(
        mockRef,
        expect.objectContaining({ prefix: 'TI', year_month: '202610', current_seq: 1 }),
        { merge: true }
      );
      expect(writeDocCounter(strictTx, { ...read, padding: 3, written: false })).toBe('TI-202610-001');
      expect(() => writeDocCounter(strictTx, read)).toThrow('DOC_COUNTER_ALREADY_WRITTEN');
    });
  });

  describe('순서 보장 (reads before writes)', () => {
    it('read -> 후속 get -> write 성공 및 write 뒤 get 차단 검증', async () => {
      const otherRef = { id: 'tokenLedger' };
      const strictTx = createStrictTx({
        get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ balance: 100 }) }),
        set: vi.fn(),
      });
      const read = await readDocCounter(strictTx, {
        company_code: 'COMP_01', prefix: 'TI', date: new Date('2026-10-10T00:00:00Z'),
      });
      const otherSnap = await strictTx.get(otherRef);
      expect(otherSnap.exists).toBe(true);

      const docNo = writeDocCounter(strictTx, read);
      expect(docNo).toBe('TI-202610-00001');

      await expect(strictTx.get({ id: 'any' })).rejects.toThrow('reads before writes');
    });
  });

  describe('KST 연월 경계 및 동일성', () => {
    it('KST 연월 경계 3종 검증', async () => {
      expect(await generateDocNumber({
        company_code: 'C', prefix: 'TI', date: new Date('2026-08-31T14:59:59Z'),
      })).toBe('TI-202608-00001');
      expect(await generateDocNumber({
        company_code: 'C', prefix: 'TI', date: new Date('2026-08-31T15:00:00Z'),
      })).toBe('TI-202609-00001');
      expect(await generateDocNumber({
        company_code: 'C', prefix: 'TI', date: new Date('2026-12-31T15:00:00Z'),
      })).toBe('TI-202701-00001');
    });

    it('generateDocNumber와 분리 호출의 결과 및 set 페이로드 동일성', async () => {
      const cases = [
        { current_seq: undefined, padding: 5, prefix: 'ti' },
        { current_seq: 42, padding: 3, prefix: 'so' },
      ];
      for (const c of cases) {
        let genPayload: any = null;
        let splitPayload: any = null;
        const makeMockTx = (onSet: (d: any) => void) => ({
          get: vi.fn().mockResolvedValue({
            exists: c.current_seq !== undefined,
            data: () => (c.current_seq !== undefined ? { current_seq: c.current_seq } : {}),
          }),
          set: vi.fn((_ref: any, data: any) => onSet(data)),
        });

        const txGen = makeMockTx((d) => { genPayload = d; });
        const numGen = await generateDocNumber({
          company_code: 'C', prefix: c.prefix, padding: c.padding, transaction: txGen as any,
        });

        const txSplit = makeMockTx((d) => { splitPayload = d; });
        const read = await readDocCounter(txSplit as any, {
          company_code: 'C', prefix: c.prefix, padding: c.padding,
        });
        const numSplit = writeDocCounter(txSplit as any, read);

        expect(numGen).toBe(numSplit);
        expect(genPayload.current_seq).toBe(splitPayload.current_seq);
        expect(genPayload.year_month).toBe(splitPayload.year_month);
        expect(genPayload.prefix).toBe(splitPayload.prefix);
      }
    });
  });

  describe('입력 거부, 경합 재시도 및 복수 접두어', () => {
    it('입력 누락 시 DB/tx 0회 호출로 즉시 throw', async () => {
      for (const input of [{ company_code: '', prefix: 'TI' }, { company_code: 'C', prefix: '' }, { company_code: '', prefix: '' }]) {
        (getAdminDb as any).mockClear();
        const tx = { get: vi.fn(), set: vi.fn() };
        await expect(generateDocNumber(input as any)).rejects.toThrow('company_code and prefix are required for doc numbering.');
        await expect(readDocCounter(tx as any, input as any)).rejects.toThrow('company_code and prefix are required for doc numbering.');
        expect(getAdminDb).not.toHaveBeenCalled();
        expect(tx.get).not.toHaveBeenCalled();
        expect(tx.set).not.toHaveBeenCalled();
      }
    });

    it('경합 시 1번째 버려지고 2번째 최신값(7->8)만 최종 반영', async () => {
      let committedData: any = null;
      (getAdminDb as any).mockReturnValue(mockDbWithDoc(
        () => ({ id: 'X_202610' }),
        async (cb: any) => {
          await cb({ get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ current_seq: 5 }) }), set: vi.fn() });
          return await cb({
            get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ current_seq: 7 }) }),
            set: vi.fn((_ref: any, data: any) => { committedData = data; }),
          });
        }
      ));
      const result = await generateDocNumber({ company_code: 'C', prefix: 'X', date: new Date('2026-10-10T00:00:00Z') });
      expect(result).toBe('X-202610-00008');
      expect(committedData.current_seq).toBe(8);
    });

    it('한 트랜잭션 내 접두어 A, B 각각 채번 시 서로 다른 ref로 2회 set', async () => {
      const refA = { id: 'A_202610' };
      const refB = { id: 'B_202610' };
      (getAdminDb as any).mockReturnValue(mockDbWithDoc((id: string) => (id.startsWith('A') ? refA : refB)));
      const underlyingTx = {
        get: vi.fn().mockImplementation(async (ref: any) => ({ exists: true, data: () => ({ current_seq: ref === refA ? 10 : 20 }) })),
        set: vi.fn(),
      };
      const strictTx = createStrictTx(underlyingTx);
      const readA = await readDocCounter(strictTx, { company_code: 'C', prefix: 'A', date: new Date('2026-10-10T00:00:00Z') });
      const readB = await readDocCounter(strictTx, { company_code: 'C', prefix: 'B', date: new Date('2026-10-10T00:00:00Z') });
      expect(writeDocCounter(strictTx, readA)).toBe('A-202610-00011');
      expect(writeDocCounter(strictTx, readB)).toBe('B-202610-00021');
      expect(underlyingTx.set).toHaveBeenCalledTimes(2);
      expect(underlyingTx.set).toHaveBeenNthCalledWith(1, refA, expect.objectContaining({ prefix: 'A', current_seq: 11 }), { merge: true });
      expect(underlyingTx.set).toHaveBeenNthCalledWith(2, refB, expect.objectContaining({ prefix: 'B', current_seq: 21 }), { merge: true });
    });
  });
});
