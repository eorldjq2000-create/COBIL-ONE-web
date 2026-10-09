import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkModuleEntitlement: vi.fn(),
  getAdminDb: vi.fn(),
  qmsDenied: vi.fn(),
  generateDocNumber: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/qms/qmsPermission', () => ({ qmsDenied: mocks.qmsDenied }));
vi.mock('@/lib/counters/docCounters', () => ({
  generateDocNumber: mocks.generateDocNumber,
}));

import { POST as postInspection } from './inspections/route';
import { POST as postNcr } from './ncrs/route';
import { POST as postCapa } from './capas/route';
import { POST as postEscalateCapa } from './ncrs/[id]/escalate-capa/route';

const makeReq = (url: string, body: any) =>
  new NextRequest(url, { method: 'POST', body: JSON.stringify(body) });

describe('QBR1 branch stamp on creation routes', () => {
  let createdDocs: Record<string, any>;
  let mockDb: any;

  beforeEach(() => {
    vi.clearAllMocks();
    createdDocs = {};
    mocks.qmsDenied.mockResolvedValue(null);
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mocks.generateDocNumber.mockResolvedValue('DOC-2026-001');

    mockDb = {
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((docId?: string) => ({
          collection: vi.fn((subCol: string) => ({
            doc: vi.fn((subId?: string) => {
              const id = subId || `gen-${Math.random().toString(36).slice(2, 8)}`;
              return {
                id,
                create: vi.fn(async (data: any) => {
                  createdDocs[`${subCol}/${id}`] = data;
                }),
                set: vi.fn(async (data: any) => {
                  createdDocs[`${subCol}/${id}`] = data;
                }),
                get: vi.fn(async () => ({ exists: false, data: () => ({}) })),
              };
            }),
            where: vi.fn().mockReturnThis(),
            limit: vi.fn().mockReturnThis(),
            get: vi.fn().mockResolvedValue({ empty: true, docs: [] }),
          })),
        })),
      })),
      runTransaction: vi.fn(async (cb: any) => {
        const tx = {
          get: vi.fn(async (ref: any) => ref._mockSnap),
          set: vi.fn((ref: any, data: any) => {
            createdDocs[ref.id || 'tx-set'] = data;
          }),
          update: vi.fn(),
        };
        return cb(tx);
      }),
    };
    mocks.getAdminDb.mockReturnValue(mockDb);
  });

  it('records branch_uid on inspection for branch user and HQ user', async () => {
    mocks.verifyUser.mockResolvedValueOnce({
      status: 200,
      userData: { company_code: 'COMP', uid: 'u1', role: 'member', branch_uid: 'BR-01' },
    });
    const resBranch = await postInspection(
      makeReq('http://localhost/api/qms/inspections', {
        item: { sku_code: 'SKU-A' },
        lot_size: 10,
        defect_count: 0,
      })
    );
    expect(resBranch.status).toBe(201);
    const inspCreated = Object.values(createdDocs).find((d) => d.inspection_number);
    expect(inspCreated?.branch_uid).toBe('BR-01');

    createdDocs = {};
    mocks.verifyUser.mockResolvedValueOnce({
      status: 200,
      userData: { company_code: 'COMP', uid: 'u2', role: 'admin', branch_uid: 'HQ' },
    });
    const resHq = await postInspection(
      makeReq('http://localhost/api/qms/inspections', {
        item: { sku_code: 'SKU-B' },
        lot_size: 10,
        defect_count: 0,
      })
    );
    expect(resHq.status).toBe(201);
    const inspCreatedHq = Object.values(createdDocs).find((d) => d.inspection_number);
    expect(inspCreatedHq?.branch_uid).toBe('HQ');
  });

  it('records branch_uid on NCR for branch user and HQ user', async () => {
    mocks.verifyUser.mockResolvedValueOnce({
      status: 200,
      userData: { company_code: 'COMP', uid: 'u1', role: 'member', branch_uid: 'BR-01' },
    });
    const res = await postNcr(
      makeReq('http://localhost/api/qms/ncrs', { title: 'NCR 1', affected_qty: 5 })
    );
    expect(res.status).toBe(201);
    const ncr = Object.values(createdDocs).find((d) => d.ncr_number);
    expect(ncr?.branch_uid).toBe('BR-01');

    createdDocs = {};
    mocks.verifyUser.mockResolvedValueOnce({
      status: 200,
      userData: { company_code: 'COMP', uid: 'u2', role: 'admin' },
    });
    const resHq = await postNcr(
      makeReq('http://localhost/api/qms/ncrs', { title: 'NCR HQ', affected_qty: 2 })
    );
    expect(resHq.status).toBe(201);
    const ncrHq = Object.values(createdDocs).find((d) => d.ncr_number);
    expect(ncrHq?.branch_uid).toBe('HQ');
  });

  it('records branch_uid on CAPA for branch user and HQ user', async () => {
    mocks.verifyUser.mockResolvedValueOnce({
      status: 200,
      userData: { company_code: 'COMP', uid: 'u1', role: 'member', branch_uid: 'BR-01' },
    });
    const res = await postCapa(
      makeReq('http://localhost/api/qms/capas', { title: 'CAPA 1' })
    );
    expect(res.status).toBe(201);
    const capa = Object.values(createdDocs).find((d) => d.capa_number);
    expect(capa?.branch_uid).toBe('BR-01');

    createdDocs = {};
    mocks.verifyUser.mockResolvedValueOnce({
      status: 200,
      userData: { company_code: 'COMP', uid: 'u2', role: 'admin' },
    });
    const resHq = await postCapa(
      makeReq('http://localhost/api/qms/capas', { title: 'CAPA HQ' })
    );
    expect(resHq.status).toBe(201);
    const capaHq = Object.values(createdDocs).find((d) => d.capa_number);
    expect(capaHq?.branch_uid).toBe('HQ');
  });

  it('inherits branch_uid from source NCR on escalate-capa', async () => {
    mocks.verifyUser.mockResolvedValueOnce({
      status: 200,
      userData: { company_code: 'COMP', uid: 'u-hq', role: 'admin', branch_uid: 'HQ' },
    });
    mockDb.collection = vi.fn(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn((subCol: string) => ({
          doc: vi.fn((docId?: string) => ({
            id: docId || 'capa-auto-1',
            _mockSnap: {
              exists: true,
              data: () => ({
                ncr_number: 'NCR-001',
                stage: 'UNDER_REVIEW',
                branch_uid: 'BR-SOURCE-09',
                item: { name: '부품' },
                lot: { number: 'LOT-1' },
              }),
            },
          })),
        })),
      })),
    }));

    const res = await postEscalateCapa(
      makeReq('http://localhost/api/qms/ncrs/ncr-1/escalate-capa', { title: 'Escalated' }),
      { params: Promise.resolve({ id: 'ncr-1' }) }
    );
    expect(res.status).toBe(201);
    const escalatedCapa = Object.values(createdDocs)[0];
    expect(escalatedCapa?.branch_uid).toBe('BR-SOURCE-09');
  });
});
