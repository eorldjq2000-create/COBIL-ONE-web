import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));

const dbStore = new Map<string, any>();
function makeRef(path: string): any {
  return {
    id: path.split('/').pop(),
    path,
    collection: (col: string) => ({ doc: (id: string) => makeRef(`${path}/${col}/${id}`) }),
  };
}

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {
    collection: (col: string) => ({ doc: (id: string) => makeRef(`${col}/${id}`) }),
    runTransaction: async (cb: any) => {
      const tx = {
        get: vi.fn(async (ref: any) => ({
          exists: dbStore.has(ref.path),
          data: () => dbStore.get(ref.path),
        })),
        set: vi.fn((ref: any, data: any, opts?: any) => {
          const prev = opts?.merge ? dbStore.get(ref.path) || {} : {};
          dbStore.set(ref.path, { ...prev, ...data });
        }),
      };
      return cb(tx);
    },
  },
}));

import { POST } from './route';

const makeReq = (body: any) =>
  new NextRequest('http://localhost/api/finance/journal/update', {
    method: 'POST',
    body: JSON.stringify(body),
  });

describe('POST /api/finance/journal/update - version 없는 전표 두 탭 저장 및 검증', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbStore.clear();
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_1',
      userData: { company_code: 'COMP_A', role: 'admin' },
    });
  });

  it('version 없는 전표를 두 탭에서 열어 저장 시, 첫 번째 성공 후 두 번째 탭은 409 충돌', async () => {
    // 1. DB에 version 필드가 아예 없는 레거시 전표 등록
    dbStore.set('Companies/COMP_A/JournalEntries/j_legacy', {
      status: 'DRAFT',
      date: '2026-10-15',
      description: '초기 전표(version 필드 없음)',
      // version 필드 의도적으로 누락
    });

    // 2. 탭1과 탭2 모두 version이 없으므로 0으로 읽음
    const tab1Req = makeReq({
      id: 'j_legacy',
      payload: {
        description: '탭 1에서 수정',
        version: 0,
      },
      idempotencyKey: 'tab1-save-1',
    });

    const tab2Req = makeReq({
      id: 'j_legacy',
      payload: {
        description: '탭 2에서 수정',
        version: 0,
      },
      idempotencyKey: 'tab2-save-2',
    });

    // 탭 1 저장 성공
    const res1 = await POST(tab1Req);
    expect(res1.status).toBe(200);

    // 저장 후 DB의 version은 1로 증가됨
    const savedDoc = dbStore.get('Companies/COMP_A/JournalEntries/j_legacy');
    expect(savedDoc.version).toBe(1);
    expect(savedDoc.description).toBe('탭 1에서 수정');

    // 탭 2는 여전히 version: 0 으로 저장 시도 -> 409 반환해야 함
    const res2 = await POST(tab2Req);
    expect(res2.status).toBe(409);
    const body2 = await res2.json();
    expect(body2.error).toContain('conflict');
  });

  it('음수 분개 라인은 JournalEntrySchema 검증으로 400 거부', async () => {
    dbStore.set('Companies/COMP_A/JournalEntries/j_neg', {
      status: 'DRAFT',
      date: '2026-10-15',
      description: '정상 전표',
      version: 1,
    });

    const res = await POST(makeReq({
      id: 'j_neg',
      payload: {
        version: 1,
        lines: [
          { account_code: '101', debit: -1000, credit: 0 },
          { account_code: '201', debit: 0, credit: -1000 },
        ],
      },
    }));

    expect(res.status).toBe(400);
  });

  it('lines 전달 시 total_amount 는 항상 라인 합계(sumDebit)로 재계산되어 저장', async () => {
    dbStore.set('Companies/COMP_A/JournalEntries/j_total', {
      status: 'DRAFT',
      date: '2026-10-15',
      description: '전표',
      version: 1,
      total_amount: 50000,
    });

    const res = await POST(makeReq({
      id: 'j_total',
      payload: {
        version: 1,
        description: '금액 변경',
        lines: [
          { account_code: '101', debit: 120000, credit: 0 },
          { account_code: '201', debit: 0, credit: 120000 },
        ],
      },
    }));

    expect(res.status).toBe(200);
    const saved = dbStore.get('Companies/COMP_A/JournalEntries/j_total');
    expect(saved.total_amount).toBe(120000);
  });
});
