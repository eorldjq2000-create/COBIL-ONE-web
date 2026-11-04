import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  isDocLibraryOpen: vi.fn(),
  checkRateLimit: vi.fn(),
  isStorageConfigured: vi.fn(),
  presignDocUpload: vi.fn(),
  presignDocDownload: vi.fn(),
  checkQuotaAvailable: vi.fn(),
  verifyAndResolveLink: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/docs/docFeatureFlag', () => ({ isDocLibraryOpen: mocks.isDocLibraryOpen }));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock('@/lib/docs/docStorage', () => ({
  isStorageConfigured: mocks.isStorageConfigured,
  presignDocUpload: mocks.presignDocUpload,
  presignDocDownload: mocks.presignDocDownload,
  headDocObject: vi.fn(),
  readDocHeaderBytes: vi.fn(),
  deleteDocObject: vi.fn(),
}));
vi.mock('@/services/docs/docUsageService', () => ({
  checkQuotaAvailable: mocks.checkQuotaAvailable,
  updateDocUsageTx: vi.fn(),
}));
vi.mock('@/services/docs/docAuditService', () => ({ recordDocAudit: vi.fn() }));
vi.mock('@/services/docs/docLinkService', () => ({ verifyAndResolveLink: mocks.verifyAndResolveLink }));

import { POST as uploadIntentPOST } from './upload-intent/route';
import { GET as downloadGET } from './[id]/download/route';
import { DELETE as docDELETE } from './[id]/route';

function createMockDb(storeData: Record<string, any> = {}) {
  const store = new Map<string, any>(Object.entries(storeData));
  return {
    _store: store,
    collection: (col: string) => ({
      doc: (id: string) => {
        const p = `${col}/${id}`;
        return {
          id,
          path: p,
          get: async () => ({ exists: store.has(p), data: () => store.get(p) }),
          update: async (u: any) => store.set(p, { ...(store.get(p) || {}), ...u }),
          set: async (d: any) => store.set(p, d),
          collection: (sub: string) => ({
            doc: (subId: string) => ({
              id: subId,
              get: async () => ({ exists: store.has(`${p}/${sub}/${subId}`), data: () => store.get(`${p}/${sub}/${subId}`) }),
              set: async (d: any) => store.set(`${p}/${sub}/${subId}`, d),
            }),
          }),
        };
      },
      where: () => ({ get: async () => ({ docs: [] }) }),
    }),
    batch: () => ({ set: (r: any, d: any) => store.set(r.path, d), commit: async () => {} }),
  } as any;
}

describe('Docs API Routes Verification', () => {
  const makePostReq = (body: any) =>
    new NextRequest('http://localhost/api/docs/upload-intent', { method: 'POST', body: JSON.stringify(body) });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isDocLibraryOpen.mockResolvedValue(true);
    mocks.checkRateLimit.mockResolvedValue({ success: true });
    mocks.isStorageConfigured.mockReturnValue(true);
    mocks.checkQuotaAvailable.mockResolvedValue({ allowed: true, currentBytes: 0, maxBytes: 5000 });
    mocks.presignDocUpload.mockResolvedValue({ upload_url: 'https://r2.test/upload', expires_in: 300 });
    mocks.presignDocDownload.mockResolvedValue({ download_url: 'https://r2.test/download', expires_in: 300 });
  });

  it('R2 미설정 시 503 STORAGE_NOT_CONFIGURED 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'CC', role: 'admin' } });
    mocks.isStorageConfigured.mockReturnValue(false);
    mocks.getAdminDb.mockReturnValue(createMockDb());

    const res = await uploadIntentPOST(makePostReq({
      folder_id: 'f1', title: 't', file_name: 't.pdf', mime: 'application/pdf', size_bytes: 100,
      idempotency_key: '550e8400-e29b-41d4-a716-446655440000',
    }));
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe('STORAGE_NOT_CONFIGURED');
  });

  it('용량 한도 초과 시 507 QUOTA_EXCEEDED 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'CC', role: 'admin' } });
    mocks.checkQuotaAvailable.mockResolvedValue({ allowed: false, currentBytes: 5000, maxBytes: 5000 });
    mocks.getAdminDb.mockReturnValue(createMockDb());

    const res = await uploadIntentPOST(makePostReq({
      folder_id: 'f1', title: 't', file_name: 't.pdf', mime: 'application/pdf', size_bytes: 100,
      idempotency_key: '550e8400-e29b-41d4-a716-446655440001',
    }));
    expect(res.status).toBe(507);
    expect((await res.json()).error).toBe('QUOTA_EXCEEDED');
  });

  it('멱등성 키 재요청 시 동일한 doc_id 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'CC', role: 'admin' } });
    const cached = { doc_id: 'doc-cached-1', version: 1, upload_url: 'https://r2/cache', expires_in: 300 };
    const db = createMockDb({
      'Companies/CC/System_Idempotency_Logs/550e8400-e29b-41d4-a716-446655440002': { response_data: cached },
    });
    mocks.getAdminDb.mockReturnValue(db);

    const res = await uploadIntentPOST(makePostReq({
      folder_id: 'f1', title: 't', file_name: 't.pdf', mime: 'application/pdf', size_bytes: 100,
      idempotency_key: '550e8400-e29b-41d4-a716-446655440002',
    }));
    expect(res.status).toBe(200);
    expect((await res.json()).doc_id).toBe('doc-cached-1');
  });

  it('권한 없는 폴더의 문서 다운로드 시 404 NOT_FOUND 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'u-denied',
      userData: { company_code: 'CC', role: 'member', permission_level: 1 },
    });
    const db = createMockDb({
      'Companies/CC/Documents/doc-1': { folder_id: 'f-secret', current_version: 1, kind: 'FILE', status: 'ACTIVE' },
      'Companies/CC/DocFolders/f-secret': { access: { mode: 'MANAGERS' }, managers: [] },
    });
    mocks.getAdminDb.mockReturnValue(db);

    const res = await downloadGET(new NextRequest('http://localhost/api/docs/doc-1/download'), {
      params: Promise.resolve({ id: 'doc-1' }),
    });
    expect(res.status).toBe(404);
  });

  it('legal_hold 설정된 문서는 삭제 시 409 LEGAL_HOLD 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'CC', role: 'admin' } });
    const db = createMockDb({
      'Companies/CC/Documents/doc-hold': { folder_id: 'f1', legal_hold: true, status: 'ACTIVE' },
      'Companies/CC/DocFolders/f1': { access: { mode: 'ALL' }, managers: ['u1'] },
    });
    mocks.getAdminDb.mockReturnValue(db);

    const res = await docDELETE(new NextRequest('http://localhost/api/docs/doc-hold', { method: 'DELETE' }), {
      params: Promise.resolve({ id: 'doc-hold' }),
    });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('LEGAL_HOLD');
  });

  it('LINK 문서 원본 열람 권한 없으면 404 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'CC', role: 'member' } });
    const db = createMockDb({
      'Companies/CC/Documents/doc-link': {
        kind: 'LINK_APPROVAL', source_ref: { type: 'APPROVAL', id: 'app-secret' }, status: 'ACTIVE',
      },
    });
    mocks.getAdminDb.mockReturnValue(db);
    mocks.verifyAndResolveLink.mockResolvedValue({ ok: false, code: 'FORBIDDEN' });

    const res = await downloadGET(new NextRequest('http://localhost/api/docs/doc-link/download'), {
      params: Promise.resolve({ id: 'doc-link' }),
    });
    expect(res.status).toBe(404);
  });
});
