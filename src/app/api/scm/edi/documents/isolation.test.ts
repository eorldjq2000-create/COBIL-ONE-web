import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { uploadInbound850 } from '@/services/scm/edi/inboundService';
import {
  getDocument,
  relinkDocument,
  rejectDocument,
  reopenDocument,
  listDocuments,
} from '@/services/scm/edi/ediDocumentService';
import { EdiServiceError } from '@/services/scm/edi/partnerService';
import * as serverPerms from '@/utils/permissions/serverPermissions';

vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkWritePermission: vi.fn(),
  checkViewPermission: vi.fn(),
}));

function make850(): string {
  const sPad = 'SENDER'.padEnd(15, ' ');
  const rPad = 'RECEIVER'.padEnd(15, ' ');
  return `ISA*00*          *00*          *ZZ*${sPad}*ZZ*${rPad}*261010*1200*U*00401*000000001*0*P*>~\n` +
    `GS*PO*${sPad.trim()}*${rPad.trim()}*20261010*1200*1*X*004010~\n` +
    `ST*850*0001~\nBEG*00*NE*PO-ISO*20261010~\nDTM*002*20261020~\nN1*ST*한국상사*92*12345~\n` +
    `PO1*1*10*EA*12*BP*SKU*SKU-01~\nSE*6*0001~\nGE*1*1~\nIEA*1*000000001~\n`;
}

function buildIsolationMockDb(options: {
  stores: Record<string, { partners?: Record<string, any>; documents?: Record<string, any>; isolated?: boolean }>;
}) {
  let totalWrites = 0;
  return {
    getWritesCount: () => totalWrites,
    resetWrites: () => { totalWrites = 0; },
    collectionGroup: vi.fn(() => ({
      where: vi.fn(() => ({ get: vi.fn(async () => ({ docs: [{ id: 'it1', ref: { path: 'Companies/COMP_A/Lists/l1/Items/it1' }, data: () => ({ id: 'it1' }) }] })) })),
    })),
    collection: vi.fn(() => ({
      doc: vi.fn((cc: string) => {
        const cStore = options.stores[cc] || { partners: {}, documents: {}, isolated: false };
        return {
          get: vi.fn(async () => ({ exists: true, data: () => ({ branch_isolation: Boolean(cStore.isolated) }) })),
          collection: vi.fn((subName: string) => ({
            orderBy: vi.fn(() => ({
              limit: vi.fn((lim: number) => ({
                get: vi.fn(async () => {
                  const arr = Object.entries(cStore.documents || {}).map(([id, d]) => ({ id, data: () => d }));
                  return { docs: arr.slice(0, lim) };
                }),
                startAfter: vi.fn((snap: any) => ({
                  get: vi.fn(async () => {
                    const arr = Object.entries(cStore.documents || {}).map(([id, d]) => ({ id, data: () => d }));
                    const idx = arr.findIndex((x) => x.id === snap.id);
                    return { docs: arr.slice(idx + 1, idx + 1 + lim) };
                  }),
                })),
              })),
            })),
            where: vi.fn(() => ({
              orderBy: vi.fn(() => ({
                limit: vi.fn((lim: number) => ({
                  get: vi.fn(async () => {
                    const arr = Object.entries(cStore.documents || {}).map(([id, d]) => ({ id, data: () => d }));
                    return { docs: arr.slice(0, lim) };
                  }),
                  startAfter: vi.fn((snap: any) => ({
                    get: vi.fn(async () => {
                      const arr = Object.entries(cStore.documents || {}).map(([id, d]) => ({ id, data: () => d }));
                      const idx = arr.findIndex((x) => x.id === snap.id);
                      return { docs: arr.slice(idx + 1, idx + 1 + lim) };
                    }),
                  })),
                })),
              })),
            })),
            doc: vi.fn((docId: string) => ({
              id: docId,
              collection: vi.fn(() => ({
                doc: vi.fn(() => ({ id: 'raw', get: vi.fn(async () => ({ exists: false, data: () => ({}) })) })),
                limit: vi.fn(() => ({
                  get: vi.fn(async () => ({
                    docs: [{ id: 'SKU-01', data: () => ({ partner_sku: 'SKU-01', item_id: 'it1', active: true }) }],
                  })),
                })),
              })),
              get: vi.fn(async () => {
                const map = subName === 'EdiPartners' ? cStore.partners : cStore.documents;
                const d = (map || {})[docId];
                return { exists: Boolean(d), data: () => d };
              }),
            })),
          })),
        };
      }),
    })),
    runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => {
      const realTx = {
        get: vi.fn(async (target: any) => target.get()),
        set: vi.fn(() => { totalWrites++; }),
        update: vi.fn(() => { totalWrites++; }),
      };
      const strictTx = createStrictTx(realTx);
      return cb(strictTx);
    }),
  };
}

describe('EDI Isolation & Permission Matrix (§8-7, §8-8)', () => {
  const compDocs: Record<string, any> = {
    docA: { id: 'docA', branch_uid: 'BR_A', direction: 'IN', status: 'DRAFTED', partner_id: 'pA', parsed: { lines: [] } },
    docB_in_A: { id: 'docB_in_A', branch_uid: 'BR_B', direction: 'IN', status: 'DRAFTED', partner_id: 'pA', parsed: { lines: [] } },
  };
  for (let i = 1; i <= 60; i++) {
    compDocs[`fill_${i}`] = {
      id: `fill_${i}`, branch_uid: i <= 50 ? 'BR_A' : 'BR_B', direction: 'IN', status: 'DRAFTED', partner_id: 'pA', created_at: 1000 - i,
    };
  }

  const db = buildIsolationMockDb({
    stores: {
      COMP_A: {
        isolated: true,
        partners: { pA: { id: 'pA', client_id: 'cA', sender_id: 'RECEIVER', receiver_id: 'SENDER', branch_uid: 'BR_A', status: 'LIVE' } },
        documents: compDocs,
      },
      COMP_B: {
        partners: { pB: { id: 'pB', client_id: 'cB', sender_id: 'RECEIVER', receiver_id: 'SENDER', branch_uid: 'BR_B', status: 'LIVE' } },
        documents: { docB: { id: 'docB', branch_uid: 'BR_B', direction: 'IN', status: 'DRAFTED', partner_id: 'pB' } },
      },
    },
  });

  const adminA = { uid: 'uAdmin', userData: { company_code: 'COMP_A', role: 'admin' } };
  const staffBranchA = { uid: 'uBranchA', userData: { company_code: 'COMP_A', role: 'staff', branch_uid: 'BR_A' } };
  const viewerUser = { uid: 'uViewer', userData: { company_code: 'COMP_A', role: 'viewer', branch_uid: 'BR_A' } };
  const viewOnlyUser = { uid: 'uViewOnly', userData: { company_code: 'COMP_A', role: 'staff', branch_uid: 'BR_A' } };
  const writeOnlyUser = { uid: 'uWriteOnly', userData: { company_code: 'COMP_A', role: 'staff', branch_uid: 'BR_A' } };
  const whUser = { uid: 'uWh', userData: { company_code: 'COMP_A', role: 'staff', branch_uid: 'BR_A' } };

  beforeEach(() => {
    vi.clearAllMocks();
    (serverPerms.checkWritePermission as any).mockImplementation(async (uid: string, cc: string, perm: string) => {
      return (uid === 'uBranchA' || uid === 'uWriteOnly') ? perm === 'canWriteSales' : uid === 'uWh' ? perm === 'canManageWarehouse' : false;
    });
    (serverPerms.checkViewPermission as any).mockImplementation(async (uid: string) => uid === 'uBranchA' || uid === 'uViewOnly');
  });

  it('§8-7 타 회사 B 문서/파트너 접근 시 404 및 쓰기 0', async () => {
    db.resetWrites();
    await expect(getDocument(db, adminA, 'docB')).rejects.toThrowError(EdiServiceError);
    await expect(relinkDocument(db, adminA, 'docB', 1000)).rejects.toThrowError(EdiServiceError);
    await expect(rejectDocument(db, adminA, 'docB', 'reason', 1000)).rejects.toThrowError(EdiServiceError);
    await expect(reopenDocument(db, adminA, 'docB', 1000)).rejects.toThrowError(EdiServiceError);
    const buf = Buffer.from(make850());
    await expect(uploadInbound850(db, adminA, { partnerId: 'pB', buffer: buf, nowMs: 1000 })).rejects.toThrowError(EdiServiceError);
    expect(db.getWritesCount()).toBe(0);
  });

  it('§8-8 viewer 역할은 전부 403 및 쓰기 0', async () => {
    db.resetWrites();
    await expect(getDocument(db, viewerUser, 'docA')).rejects.toThrowError(EdiServiceError);
    await expect(relinkDocument(db, viewerUser, 'docA', 1000)).rejects.toThrowError(EdiServiceError);
    await expect(rejectDocument(db, viewerUser, 'docA', 'reason', 1000)).rejects.toThrowError(EdiServiceError);
    await expect(reopenDocument(db, viewerUser, 'docA', 1000)).rejects.toThrowError(EdiServiceError);
    const buf = Buffer.from(make850());
    await expect(uploadInbound850(db, viewerUser, { partnerId: 'pA', buffer: buf, nowMs: 1000 })).rejects.toThrowError(EdiServiceError);
    expect(db.getWritesCount()).toBe(0);
  });

  it('§8-8 canViewSales 만 → GET 200, POST 403 및 쓰기 0', async () => {
    db.resetWrites();
    await expect(getDocument(db, viewOnlyUser, 'docA')).resolves.toBeDefined();
    await expect(rejectDocument(db, viewOnlyUser, 'docA', 'reason', 1000)).rejects.toThrowError(EdiServiceError);
    await expect(relinkDocument(db, viewOnlyUser, 'docA', 1000)).rejects.toThrowError(EdiServiceError);
    await expect(reopenDocument(db, viewOnlyUser, 'docA', 1000)).rejects.toThrowError(EdiServiceError);
    const buf = Buffer.from(make850());
    await expect(uploadInbound850(db, viewOnlyUser, { partnerId: 'pA', buffer: buf, nowMs: 1000 })).rejects.toThrowError(EdiServiceError);
    expect(db.getWritesCount()).toBe(0);
  });

  it('§8-8 canWriteSales 만 → 업로드/반려 200, canManageWarehouse 만 → 업로드 403', async () => {
    const buf = Buffer.from(make850());
    await expect(uploadInbound850(db, writeOnlyUser, { partnerId: 'pA', buffer: buf, nowMs: 1000 })).resolves.toBeDefined();
    await expect(rejectDocument(db, writeOnlyUser, 'docA', 'reason', 1000)).resolves.toBeDefined();
    db.resetWrites();
    await expect(uploadInbound850(db, whUser, { partnerId: 'pA', buffer: buf, nowMs: 1000 })).rejects.toThrowError(EdiServiceError);
    expect(db.getWritesCount()).toBe(0);
  });

  it('§8-8 지점 격리된 회사: A 지점 사용자 → B 지점 문서 404 및 목록 채움 루프', async () => {
    await expect(getDocument(db, staffBranchA, 'docB_in_A')).rejects.toThrowError(EdiServiceError);
    const res = await listDocuments(db, staffBranchA, { direction: 'IN' });
    expect(res.documents.some((d) => d.branch_uid === 'BR_B')).toBe(false);
    expect(res.documents.length).toBe(50);
  });
});
