import { describe, expect, it, beforeEach } from 'vitest';
import { makeTradeTestDb } from './testing/tradeTestDb';
import { readLcContext } from './lcContextRead';

describe('readLcContext', () => {
  const cc = 'COMP_A';
  const lcId = 'LC_001';
  let testDb: ReturnType<typeof makeTradeTestDb>;

  beforeEach(() => {
    testDb = makeTradeTestDb();
  });

  it('returns lc null when letter of credit does not exist', async () => {
    const res = await readLcContext((x) => x.get(), testDb.db, cc, lcId, 'ALL');
    expect(res.lc).toBeNull();
    expect(res.candidates).toEqual([]);
  });

  it('returns lc null when letter of credit is out of branch scope', async () => {
    testDb.seed(`Companies/${cc}/LettersOfCredit/${lcId}`, {
      rev: 1,
      lc_number: 'LC123',
      branch_uid: 'branch_2',
    });

    const res = await readLcContext((x) => x.get(), testDb.db, cc, lcId, ['branch_1']);
    expect(res.lc).toBeNull();
  });

  it('returns lc null when letter of credit exists in another company path', async () => {
    testDb.seed(`Companies/COMP_B/LettersOfCredit/${lcId}`, {
      rev: 1,
      lc_number: 'LC123',
    });

    const res = await readLcContext((x) => x.get(), testDb.db, cc, lcId, 'ALL');
    expect(res.lc).toBeNull();
  });

  it('queries candidates with matching lc_id and CONFIRMED status only, filtering out other statuses and out-of-scope branch documents', async () => {
    testDb.seed(`Companies/${cc}/LettersOfCredit/${lcId}`, {
      rev: 2,
      lc_number: 'LC123',
      branch_uid: 'branch_1',
    });

    // 1. Confirmed doc in scope
    testDb.seed(`Companies/${cc}/TradeDocuments/doc_ok_1`, {
      lc_id: lcId,
      status: 'CONFIRMED',
      doc_type: 'BL',
      rev: 3,
      confirmed_at: 1000,
      branch_uid: 'branch_1',
      fields: { bl_number: { value: 'BL-001' } },
    });

    // 2. Confirmed doc in scope without fields or confirmed_at
    testDb.seed(`Companies/${cc}/TradeDocuments/doc_ok_2`, {
      lc_id: lcId,
      status: 'CONFIRMED',
      doc_type: 'INVOICE',
      rev: 1,
      branch_uid: 'branch_1',
    });

    // 3. Different status: EXTRACTED
    testDb.seed(`Companies/${cc}/TradeDocuments/doc_extracted`, {
      lc_id: lcId,
      status: 'EXTRACTED',
      doc_type: 'BL',
      branch_uid: 'branch_1',
    });

    // 4. Different status: VOID
    testDb.seed(`Companies/${cc}/TradeDocuments/doc_void`, {
      lc_id: lcId,
      status: 'VOID',
      doc_type: 'BL',
      branch_uid: 'branch_1',
    });

    // 5. Different lc_id
    testDb.seed(`Companies/${cc}/TradeDocuments/doc_other_lc`, {
      lc_id: 'LC_OTHER',
      status: 'CONFIRMED',
      doc_type: 'BL',
      branch_uid: 'branch_1',
    });

    // 6. Confirmed doc but out of scope branch
    testDb.seed(`Companies/${cc}/TradeDocuments/doc_other_branch`, {
      lc_id: lcId,
      status: 'CONFIRMED',
      doc_type: 'PACKING',
      branch_uid: 'branch_2',
    });

    const res = await readLcContext((x) => x.get(), testDb.db, cc, lcId, ['branch_1']);
    expect(res.lc).toEqual({
      id: lcId,
      rev: 2,
      lc_number: 'LC123',
      branch_uid: 'branch_1',
    });
    expect(res.candidates).toHaveLength(2);
    expect(res.candidates.map((c) => c.id).sort()).toEqual(['doc_ok_1', 'doc_ok_2']);

    const doc1 = res.candidates.find((c) => c.id === 'doc_ok_1')!;
    expect(doc1.doc_type).toBe('BL');
    expect(doc1.rev).toBe(3);
    expect(doc1.confirmed_at).toBe(1000);
    expect(doc1.fields).toEqual({ bl_number: { value: 'BL-001' } });

    const doc2 = res.candidates.find((c) => c.id === 'doc_ok_2')!;
    expect(doc2.doc_type).toBe('INVOICE');
    expect(doc2.rev).toBe(1);
    expect(doc2.confirmed_at).toBeNull();
    expect(doc2.fields).toEqual({});
  });

  it('runs safely inside strict transaction and performs read only (writes: 0)', async () => {
    testDb.seed(`Companies/${cc}/LettersOfCredit/${lcId}`, {
      rev: 1,
      lc_number: 'LC123',
    });
    testDb.seed(`Companies/${cc}/TradeDocuments/doc_1`, {
      lc_id: lcId,
      status: 'CONFIRMED',
      doc_type: 'BL',
      rev: 1,
      confirmed_at: 100,
    });

    const result = await testDb.db.runTransaction(async (t: any) => {
      return readLcContext((x) => t.get(x), testDb.db, cc, lcId, 'ALL');
    });

    expect(result.lc?.id).toBe(lcId);
    expect(result.candidates).toHaveLength(1);
    expect(testDb.writes).toHaveLength(0);
  });
});
