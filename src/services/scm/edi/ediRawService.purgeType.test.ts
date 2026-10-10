import { describe, it, expect, vi } from 'vitest';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { downloadRaw, deleteRaw } from './ediRawService';

function buildMockDb(init: {
  docs?: Record<string, any>;
  payloads?: Record<string, any>;
}) {
  const store = {
    docs: init.docs ? { ...init.docs } : {},
    payloads: init.payloads ? { ...init.payloads } : {},
    auditLogs: [] as any[],
  };
  let writeCount = 0;

  const mockDb: any = {
    getWritesCount: () => writeCount,
    store,
    collection: vi.fn((cName: string) => {
      if (cName === 'Users') {
        return {
          doc: vi.fn(() => ({
            get: vi.fn(async () => ({
              exists: true,
              data: () => ({ company_code: 'COMP_A', rank: '이사' }),
            })),
          })),
        };
      }
      return {
        doc: vi.fn(() => ({
          get: vi.fn(async () => ({
            exists: true,
            data: () => ({ branch_isolation: false }),
          })),
          collection: vi.fn((sub: string) => {
            if (sub === 'AuditLogs') {
              return {
                doc: vi.fn(() => ({ id: `audit_${store.auditLogs.length + 1}` })),
              };
            }
            if (sub === 'EdiDocuments') {
              return {
                doc: vi.fn((docId: string) => ({
                  id: docId,
                  collection: vi.fn(() => ({
                    doc: vi.fn(() => ({
                      id: 'raw',
                      get: vi.fn(async () => ({
                        exists: Boolean(store.payloads[docId]),
                        data: () => store.payloads[docId],
                      })),
                    })),
                  })),
                  get: vi.fn(async () => ({
                    exists: Boolean(store.docs[docId]),
                    data: () => store.docs[docId],
                  })),
                })),
              };
            }
            return {};
          }),
        })),
      };
    }),
    runTransaction: vi.fn(async (cb: any) => {
      const underlying = {
        get: vi.fn(async (ref: any) => ref.get()),
        delete: vi.fn((ref: any) => {
          writeCount++;
          if (ref.id === 'raw') delete store.payloads['DOC_01'];
        }),
        update: vi.fn((ref: any, data: any) => {
          writeCount++;
          if (store.docs[ref.id]) store.docs[ref.id] = { ...store.docs[ref.id], ...data };
        }),
        set: vi.fn((_ref: any, data: any) => {
          writeCount++;
          store.auditLogs.push(data);
        }),
      };
      return cb(createStrictTx(underlying));
    }),
  };
  return mockDb;
}

const adminActor = {
  uid: 'u_admin',
  userData: { company_code: 'COMP_A', role: 'admin', name: 'Admin', rank: '이사' },
};

describe('ediRawService raw_purge_type', () => {
  const baseDoc = {
    id: 'DOC_01', direction: 'OUT', doc_type: '856', status: 'SENT',
    branch_uid: 'BR_MAIN', raw_expires_at: 999999999, raw_purged_at: null,
  };
  const basePayload = { text: 'ISA*00*...~', bytes: 100, sha256: 'abc' };

  it('deleteRaw records raw_purge_type: "MANUAL" along with raw_purged_at in same transaction', async () => {
    const db = buildMockDb({
      docs: { DOC_01: { ...baseDoc } },
      payloads: { DOC_01: basePayload },
    });

    const res = await deleteRaw(db, adminActor, 'DOC_01', '개인정보 보호 요청 수동 삭제', 2000);
    expect(res.success).toBe(true);

    const updatedDoc = db.store.docs['DOC_01'];
    expect(updatedDoc.raw_purged_at).toBe(2000);
    expect(updatedDoc.raw_purge_type).toBe('MANUAL');
    expect(updatedDoc.raw_expires_at).toBeNull();
  });

  it('downloadRaw returns raw_purge_type in error details for manually purged doc', async () => {
    const db = buildMockDb({
      docs: { DOC_01: { ...baseDoc, raw_purged_at: 2000, raw_purge_type: 'MANUAL' } },
      payloads: {},
    });

    await expect(downloadRaw(db, adminActor, 'DOC_01')).rejects.toMatchObject({
      status: 410,
      code: 'RAW_PURGED',
      details: { raw_purge_type: 'MANUAL' },
    });
  });

  it('downloadRaw returns raw_purge_type: "EXPIRED" in error details for cron-purged doc', async () => {
    const db = buildMockDb({
      docs: { DOC_01: { ...baseDoc, raw_purged_at: 3000, raw_purge_type: 'EXPIRED' } },
      payloads: {},
    });

    await expect(downloadRaw(db, adminActor, 'DOC_01')).rejects.toMatchObject({
      status: 410,
      code: 'RAW_PURGED',
      details: { raw_purge_type: 'EXPIRED' },
    });
  });

  it('downloadRaw returns raw_purge_type: null in error details if raw_purge_type was not set', async () => {
    const db = buildMockDb({
      docs: { DOC_01: { ...baseDoc, raw_purged_at: 1000 } },
      payloads: {},
    });

    await expect(downloadRaw(db, adminActor, 'DOC_01')).rejects.toMatchObject({
      status: 410,
      code: 'RAW_PURGED',
      details: { raw_purge_type: null },
    });
  });

  it('deleteRaw returns raw_purge_type in error details when document was already purged', async () => {
    const db = buildMockDb({
      docs: { DOC_01: { ...baseDoc, raw_purged_at: 2000, raw_purge_type: 'MANUAL' } },
      payloads: {},
    });

    await expect(deleteRaw(db, adminActor, 'DOC_01', '중복 삭제 시도', 4000)).rejects.toMatchObject({
      status: 410,
      code: 'RAW_PURGED',
      details: { raw_purge_type: 'MANUAL' },
    });
  });
});
