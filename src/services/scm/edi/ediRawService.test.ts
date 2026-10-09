import { describe, it, expect, vi } from 'vitest';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { downloadRaw, deleteRaw } from './ediRawService';

function buildMockDb(init: {
  docs?: Record<string, any>;
  payloads?: Record<string, any>;
  auditLogs?: any[];
  failAudit?: boolean;
}) {
  const store = {
    docs: init.docs ? { ...init.docs } : {},
    payloads: init.payloads ? { ...init.payloads } : {},
    auditLogs: init.auditLogs || [],
  };
  let writeCount = 0;

  const mockDb: any = {
    getWritesCount: () => writeCount,
    store,
    collection: vi.fn((cName: string) => {
      if (cName === 'Users') {
        return {
          doc: vi.fn((uid: string) => ({
            get: vi.fn(async () => ({
              exists: true,
              data: () => ({
                company_code: 'COMP_A',
                rank: uid === 'u_sales' ? '팀원' : '지점장',
                custom_permissions: uid === 'u_sales' ? { canWriteSales: true } : { canManageWarehouse: true },
              }),
            })),
          })),
        };
      }
      return {
        doc: vi.fn((cc: string) => ({
          get: vi.fn(async () => ({
            exists: true,
            data: () => ({ branch_isolation: true, rankPermissionMatrix: { canManageWarehouse: { 지점장: true }, canWriteSales: { 팀원: true } } }),
          })),
          collection: vi.fn((sub: string) => {
            if (sub === 'AuditLogs') {
              return {
                doc: vi.fn(() => ({
                  id: `audit_${store.auditLogs.length + 1}`,
                })),
              };
            }
            if (sub === 'EdiDocuments') {
              return {
                doc: vi.fn((docId: string) => ({
                  id: docId,
                  collection: vi.fn(() => ({
                    doc: vi.fn(() => ({
                      id: 'raw',
                      get: vi.fn(async () => ({ exists: Boolean(store.payloads[docId]), data: () => store.payloads[docId] })),
                    })),
                  })),
                  get: vi.fn(async () => ({ exists: Boolean(store.docs[docId]), data: () => store.docs[docId] })),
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
        set: vi.fn((ref: any, data: any) => {
          if (init.failAudit) throw new Error('AUDIT_WRITE_FAILED');
          writeCount++;
          store.auditLogs.push(data);
        }),
      };
      return cb(createStrictTx(underlying));
    }),
  };
  return mockDb;
}

const adminActor = { uid: 'u_admin', userData: { company_code: 'COMP_A', role: 'admin', name: 'Admin', rank: '이사' } };
const salesActor = { uid: 'u_sales', userData: { company_code: 'COMP_A', role: 'user', name: 'Sales', rank: '팀원' } };
const viewerActor = { uid: 'u_view', userData: { company_code: 'COMP_A', role: 'viewer' } };
const branchActor = { uid: 'u_br', userData: { company_code: 'COMP_A', role: 'user', rank: '팀원', branch_uid: 'BR_OTHER' } };

describe('ediRawService', () => {
  const baseDoc = {
    id: 'DOC_01', direction: 'OUT', doc_type: '856', status: 'SENT',
    branch_uid: 'BR_MAIN', raw_expires_at: 999999999, raw_purged_at: null,
  };
  const basePayload = { text: 'ISA*00*...~', bytes: 100, sha256: 'abc' };

  it('downloadRaw succeeds for W (sales) and X (admin)', async () => {
    const db = buildMockDb({ docs: { DOC_01: baseDoc }, payloads: { DOC_01: basePayload } });
    const resAdmin = await downloadRaw(db, adminActor, 'DOC_01');
    expect(resAdmin.text).toBe(basePayload.text);
    expect(resAdmin.filename).toBe('DOC_01.edi');

    const resSales = await downloadRaw(db, salesActor, 'DOC_01');
    expect(resSales.text).toBe(basePayload.text);
  });

  it('downloadRaw rejects viewer with 403', async () => {
    const db = buildMockDb({ docs: { DOC_01: baseDoc }, payloads: { DOC_01: basePayload } });
    await expect(downloadRaw(db, viewerActor, 'DOC_01')).rejects.toMatchObject({ status: 403, code: 'EDI_FORBIDDEN' });
  });

  it('downloadRaw rejects other branch with 404', async () => {
    const db = buildMockDb({ docs: { DOC_01: baseDoc }, payloads: { DOC_01: basePayload } });
    await expect(downloadRaw(db, branchActor, 'DOC_01')).rejects.toMatchObject({ status: 404, code: 'DOCUMENT_NOT_FOUND' });
  });

  it('downloadRaw rejects purged raw document with 410 RAW_PURGED', async () => {
    const db = buildMockDb({ docs: { DOC_01: { ...baseDoc, raw_purged_at: 1000 } }, payloads: {} });
    await expect(downloadRaw(db, adminActor, 'DOC_01')).rejects.toMatchObject({ status: 410, code: 'RAW_PURGED' });
  });

  it('deleteRaw purges raw payload, updates doc, and records audit in same transaction', async () => {
    const db = buildMockDb({ docs: { DOC_01: baseDoc }, payloads: { DOC_01: basePayload } });
    const res = await deleteRaw(db, adminActor, 'DOC_01', '개인정보 보호 요청 삭제', 2000);
    expect(res.success).toBe(true);

    expect(db.store.payloads['DOC_01']).toBeUndefined();
    expect(db.store.docs['DOC_01'].raw_purged_at).toBe(2000);
    expect(db.store.docs['DOC_01'].raw_expires_at).toBeNull();

    expect(db.store.auditLogs).toHaveLength(1);
    const audit = db.store.auditLogs[0];
    expect(audit.document_id).toBe('DOC_01');
    expect(audit.user_uid).toBe('u_admin');
    expect(audit.module).toBe('EdiDocuments');
    expect(audit.action).toBe('DELETE');
    expect(audit.snapshot).toEqual({ event: 'EDI_RAW_DELETE', reason: '개인정보 보호 요청 삭제' });
  });

  it('deleteRaw rolls back payload deletion if audit write fails', async () => {
    const db = buildMockDb({ docs: { DOC_01: baseDoc }, payloads: { DOC_01: basePayload }, failAudit: true });
    await expect(deleteRaw(db, adminActor, 'DOC_01', '사유', 2000)).rejects.toThrow('AUDIT_WRITE_FAILED');
  });

  it('deleteRaw rejects DRAFTED or GENERATED status with 409 INVALID_STATUS', async () => {
    const db = buildMockDb({ docs: { DOC_01: { ...baseDoc, status: 'GENERATED' } }, payloads: { DOC_01: basePayload } });
    await expect(deleteRaw(db, adminActor, 'DOC_01', '사유')).rejects.toMatchObject({ status: 409, code: 'INVALID_STATUS' });
  });

  it('deleteRaw rejects empty or >200 char reason with 400 INVALID_REASON', async () => {
    const db = buildMockDb({ docs: { DOC_01: baseDoc }, payloads: { DOC_01: basePayload } });
    await expect(deleteRaw(db, adminActor, 'DOC_01', '')).rejects.toMatchObject({ status: 400, code: 'INVALID_REASON' });
    await expect(deleteRaw(db, adminActor, 'DOC_01', 'A'.repeat(201))).rejects.toMatchObject({ status: 400, code: 'INVALID_REASON' });
  });

  it('deleteRaw rejects non-settings role with 403 EDI_FORBIDDEN', async () => {
    const db = buildMockDb({ docs: { DOC_01: baseDoc }, payloads: { DOC_01: basePayload } });
    await expect(deleteRaw(db, salesActor, 'DOC_01', '사유')).rejects.toMatchObject({ status: 403, code: 'EDI_FORBIDDEN' });
  });
});
