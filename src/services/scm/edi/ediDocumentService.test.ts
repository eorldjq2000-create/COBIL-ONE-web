import { describe, it, expect, vi } from 'vitest';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import {
  listDocuments,
  getDocument,
  relinkDocument,
  rejectDocument,
  reopenDocument,
} from './ediDocumentService';
import { EdiServiceError } from './partnerService';

function buildMockDb(store: {
  documents?: Record<string, any>;
  partners?: Record<string, any>;
  item_map?: any[];
  items?: any[];
}) {
  const docs = store.documents || {};
  let totalWrites = 0;

  return {
    getWritesCount: () => totalWrites,
    collectionGroup: vi.fn(() => ({
      where: vi.fn(() => ({
        get: vi.fn(async () => ({
          docs: (store.items || []).map((it) => ({
            id: it.id,
            ref: { path: `Companies/COMP_A/Lists/l1/Items/${it.id}` },
            data: () => it,
          })),
        })),
      })),
    })),
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn((subName: string) => ({
          where: vi.fn(() => ({
            where: vi.fn(() => ({
              orderBy: vi.fn(() => ({
                limit: vi.fn((lim: number) => ({
                  get: vi.fn(async () => ({
                    docs: Object.entries(docs).slice(0, lim).map(([id, d]) => ({ id, data: () => d })),
                  })),
                  startAfter: vi.fn(() => ({
                    get: vi.fn(async () => ({
                      docs: Object.entries(docs).slice(50, 50 + lim).map(([id, d]) => ({ id, data: () => d })),
                    })),
                  })),
                })),
              })),
            })),
            orderBy: vi.fn(() => ({
              limit: vi.fn((lim: number) => ({
                get: vi.fn(async () => ({
                  docs: Object.entries(docs).slice(0, lim).map(([id, d]) => ({ id, data: () => d })),
                })),
                startAfter: vi.fn(() => ({
                  get: vi.fn(async () => ({
                    docs: Object.entries(docs).slice(50, 50 + lim).map(([id, d]) => ({ id, data: () => d })),
                  })),
                })),
              })),
            })),
          })),
          orderBy: vi.fn(() => ({
            limit: vi.fn((lim: number) => ({
              get: vi.fn(async () => ({
                docs: Object.entries(docs).slice(0, lim).map(([id, d]) => ({ id, data: () => d })),
              })),
            })),
          })),
          doc: vi.fn((subId: string) => ({
            id: subId,
            collection: vi.fn(() => ({
              limit: vi.fn(() => ({
                get: vi.fn(async () => ({
                  docs: (store.item_map || []).map((im) => ({ id: im.partner_sku, data: () => im })),
                })),
              })),
            })),
            get: vi.fn(async () => {
              if (subName === 'EdiPartners') {
                const p = (store.partners || {})[subId];
                return { exists: Boolean(p), data: () => p };
              }
              const d = docs[subId];
              return { exists: Boolean(d), data: () => d };
            }),
            update: vi.fn(async (up: any) => {
              totalWrites++;
              docs[subId] = { ...docs[subId], ...up };
            }),
          })),
        })),
        get: vi.fn(async () => ({ exists: true, data: () => ({ branch_isolation: false }) })),
      })),
    })),
    runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => {
      const realTx = {
        get: vi.fn(async (target: any) => target.get()),
        update: vi.fn((ref: any, data: any) => {
          totalWrites++;
          docs[ref.id] = { ...docs[ref.id], ...data };
        }),
      };
      const strictTx = createStrictTx(realTx);
      return cb(strictTx);
    }),
  };
}

const actor = { uid: 'u1', userData: { company_code: 'COMP_A', role: 'admin', branch_uid: 'HQ' } };

describe('ediDocumentService with strictTx (§8-8, 2-13 F)', () => {
  it('목록 필터 허용 5조합 통과 및 그 밖 조합 400 FILTER_NOT_SUPPORTED', async () => {
    const db = buildMockDb({ documents: { d1: { id: 'd1', direction: 'IN', status: 'DRAFTED', partner_id: 'p1' } } });
    await expect(listDocuments(db, actor, { direction: 'IN' })).resolves.toBeDefined();
    await expect(listDocuments(db, actor, { direction: 'IN', status: 'DRAFTED' })).resolves.toBeDefined();
    await expect(listDocuments(db, actor, { direction: 'IN', partner_id: 'p1' })).resolves.toBeDefined();
    await expect(listDocuments(db, actor, { status: 'DRAFTED' })).resolves.toBeDefined();
    await expect(listDocuments(db, actor, { status: 'DRAFTED', partner_id: 'p1' })).resolves.toBeDefined();

    await expect(listDocuments(db, actor, {})).rejects.toThrowError(EdiServiceError);
    await expect(listDocuments(db, actor, { partner_id: 'p1' })).rejects.toThrowError(EdiServiceError);
    await expect(listDocuments(db, actor, { direction: 'IN', status: 'DRAFTED', partner_id: 'p1' })).rejects.toThrowError(EdiServiceError);
  });

  it('50건 커서 페이징 지원', async () => {
    const bigDocs: Record<string, any> = {};
    for (let i = 1; i <= 60; i++) {
      bigDocs[`doc_${i}`] = { id: `doc_${i}`, direction: 'IN', status: 'DRAFTED', created_at: 1000 - i };
    }
    const db = buildMockDb({ documents: bigDocs });
    const res1 = await listDocuments(db, actor, { direction: 'IN' });
    expect(res1.documents.length).toBe(50);
    expect(res1.next_cursor).toBe('doc_50');

    const res2 = await listDocuments(db, actor, { direction: 'IN', cursor: 'doc_50' });
    expect(res2.documents.length).toBe(10);
    expect(res2.next_cursor).toBeNull();
  });

  it('상세 조회 시 원문(Payload)을 읽지 않고 미포함', async () => {
    const db = buildMockDb({ documents: { d1: { id: 'd1', direction: 'IN', status: 'DRAFTED', text: 'SHOULD_NOT_LEAK' } } });
    const res = await getDocument(db, actor, 'd1');
    expect(res.document.doc_id).toBe('d1');
    expect((res.document as any).text).toBeUndefined();
  });

  it('relink 후 대응표 추가된 줄이 OK로 변환 및 DRAFTED 승격', async () => {
    const db = buildMockDb({
      documents: {
        d1: {
          id: 'd1', partner_id: 'p1', direction: 'IN', status: 'PARSED',
          parsed: { lines: [{ line_no: 1, partner_sku: 'SKU-01', qty: 10, uom: 'EA', unit_price: 10, match: 'UNMAPPED' }] },
        },
      },
      partners: { p1: { id: 'p1', archived_at: null } },
      item_map: [{ partner_sku: 'SKU-01', item_id: 'item_1', active: true }],
      items: [{ id: 'item_1' }],
    });
    const res = await relinkDocument(db, actor, 'd1', 2000);
    expect(res.status).toBe('DRAFTED');
    expect(res.unmapped_count).toBe(0);
    expect(res.lines[0].match).toBe('OK');
  });

  it('반려·다시 열기 상태표 및 reason 검증', async () => {
    const db = buildMockDb({
      documents: {
        d_draft: { id: 'd_draft', status: 'DRAFTED' },
        d_fail: { id: 'd_fail', status: 'PARSE_FAILED', errors: [{ code: 'ERR' }] },
        d_conf: { id: 'd_conf', status: 'CONFIRMED' },
        d_rej: { id: 'd_rej', status: 'REJECTED' },
        d_rej_err: { id: 'IN850ERR_1', status: 'REJECTED', errors: [{ code: 'ERR' }] },
      },
    });

    await expect(rejectDocument(db, actor, 'd_draft', '', 1000)).rejects.toThrow();
    await expect(rejectDocument(db, actor, 'd_draft', 'A'.repeat(201), 1000)).rejects.toThrow();
    await expect(rejectDocument(db, actor, 'd_conf', 'wrong', 1000)).rejects.toThrow();

    await rejectDocument(db, actor, 'd_draft', 'valid reason', 1000);
    expect(await reopenDocument(db, actor, 'd_draft', 2000)).toEqual({ doc_id: 'd_draft', status: 'DRAFTED' });

    await rejectDocument(db, actor, 'd_fail', 'parse error reason', 1000);
    expect(await reopenDocument(db, actor, 'd_fail', 2000)).toEqual({ doc_id: 'd_fail', status: 'PARSE_FAILED' });
  });
});
