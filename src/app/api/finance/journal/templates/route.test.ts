import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  checkViewPermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'SERVER_TIMESTAMP' },
}));

import { GET, POST, DELETE } from './route';

describe('/api/finance/journal/templates', () => {
  let docStore: Record<string, any>;

  beforeEach(() => {
    vi.clearAllMocks();
    docStore = {};

    const mockDocRef = {
      get: vi.fn(async () => ({
        exists: Boolean(docStore['accounting']),
        data: () => docStore['accounting'] || {},
      })),
      set: vi.fn(async (data: any, options?: { merge: boolean }) => {
        if (options?.merge && docStore['accounting']) {
          docStore['accounting'] = { ...docStore['accounting'], ...data };
        } else {
          docStore['accounting'] = data;
        }
      }),
    };

    const mockDb = {
      collection: (col1: string) => ({
        doc: (d1: string) => ({
          collection: (col2: string) => ({
            doc: (d2: string) => mockDocRef,
          }),
        }),
      }),
      runTransaction: vi.fn(async (callback: (tx: any) => Promise<any>) => {
        const tx = {
          get: vi.fn(async () => ({
            exists: Boolean(docStore['accounting']),
            data: () => docStore['accounting'] || {},
          })),
          set: vi.fn((ref: any, data: any, options?: { merge: boolean }) => {
            if (options?.merge && docStore['accounting']) {
              docStore['accounting'] = { ...docStore['accounting'], ...data };
            } else {
              docStore['accounting'] = data;
            }
          }),
        };
        return await callback(tx);
      }),
    };

    mocks.getAdminDb.mockReturnValue(mockDb);

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-1', role: 'member' },
    });
    mocks.checkViewPermission.mockResolvedValue(true);
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  it('1. 권한 부재 시 403 Forbidden 반환', async () => {
    mocks.checkViewPermission.mockResolvedValue(false);
    const getReq = new NextRequest('http://localhost:3000/api/finance/journal/templates');
    const getRes = await GET(getReq);
    expect(getRes.status).toBe(403);

    mocks.checkWritePermission.mockResolvedValue(false);
    const postReq = new NextRequest('http://localhost:3000/api/finance/journal/templates', {
      method: 'POST',
      body: JSON.stringify({ name: '임대료', lines: [{ account_code: '101', side: 'debit' }] }),
    });
    const postRes = await POST(postReq);
    expect(postRes.status).toBe(403);
  });

  it('2. 템플릿 개수가 50개 초과 시 400 Bad Request 반환', async () => {
    const existing50 = Array.from({ length: 50 }, (_, i) => ({
      id: `tmpl-${i}`,
      name: `템플릿-${i}`,
      lines: [{ account_code: '101', side: 'debit' }],
    }));
    docStore['accounting'] = { journal_templates: existing50 };

    const req = new NextRequest('http://localhost:3000/api/finance/journal/templates', {
      method: 'POST',
      body: JSON.stringify({
        name: '51번째 신규 템플릿',
        lines: [{ account_code: '101', side: 'debit' }],
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('50개');
  });

  it('3. 분개 라인에 전달된 금액 필드는 저장 시 무시된다', async () => {
    const req = new NextRequest('http://localhost:3000/api/finance/journal/templates', {
      method: 'POST',
      body: JSON.stringify({
        name: '식대 분개',
        lines: [
          { account_code: '811', account_name: '복리후생비', side: 'debit', memo: '점심식대', amount: 50000, debit: 50000 },
          { account_code: '101', account_name: '보통예금', side: 'credit', memo: '카드결제', amount: 50000, credit: 50000 },
        ],
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);

    const storedList = docStore['accounting']?.journal_templates;
    expect(storedList).toHaveLength(1);
    expect(storedList[0].name).toBe('식대 분개');
    expect(storedList[0].lines[0]).toEqual({
      account_code: '811',
      account_name: '복리후생비',
      side: 'debit',
      memo: '점심식대',
    });
    expect((storedList[0].lines[0] as any).amount).toBeUndefined();
    expect((storedList[0].lines[0] as any).debit).toBeUndefined();
  });

  it('4. 동일한 이름의 템플릿 저장 시 기존 템플릿을 덮어쓴다', async () => {
    docStore['accounting'] = {
      journal_templates: [
        {
          id: 'orig-id-1',
          name: '월세 전표',
          lines: [{ account_code: '819', side: 'debit', memo: '구 월세' }],
        },
      ],
    };

    const req = new NextRequest('http://localhost:3000/api/finance/journal/templates', {
      method: 'POST',
      body: JSON.stringify({
        name: '월세 전표',
        lines: [
          { account_code: '819', account_name: '지급임차료', side: 'debit', memo: '신규 임차료' },
          { account_code: '103', account_name: '보통예금', side: 'credit', memo: '계좌이체' },
        ],
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);

    const storedList = docStore['accounting']?.journal_templates;
    expect(storedList).toHaveLength(1);
    expect(storedList[0].id).toBe('orig-id-1');
    expect(storedList[0].lines).toHaveLength(2);
    expect(storedList[0].lines[0].memo).toBe('신규 임차료');
  });

  it('5. DELETE ?id= 로 템플릿을 삭제할 수 있다', async () => {
    docStore['accounting'] = {
      journal_templates: [
        { id: 'del-1', name: '삭제대상', lines: [{ account_code: '101', side: 'debit' }] },
        { id: 'keep-2', name: '유지대상', lines: [{ account_code: '103', side: 'debit' }] },
      ],
    };

    const req = new NextRequest('http://localhost:3000/api/finance/journal/templates?id=del-1', {
      method: 'DELETE',
    });
    const res = await DELETE(req);
    expect(res.status).toBe(200);

    const storedList = docStore['accounting']?.journal_templates;
    expect(storedList).toHaveLength(1);
    expect(storedList[0].id).toBe('keep-2');
  });
});
