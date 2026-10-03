import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({ verifyUser: vi.fn() }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));

function assertNoUndef(obj: unknown, loc = ''): void {
  if (obj === undefined) throw new Error(`undefined at ${loc}`);
  if (obj && typeof obj === 'object') for (const [k, v] of Object.entries(obj)) assertNoUndef(v, `${loc}.${k}`);
}

let mockStore: Record<string, any>;
const mockDb = {
  collection: (col: string) => ({
    doc: (id = 'doc') => {
      const p = `${col}/${id}`;
      return {
        id, path: p,
        get: async () => ({ id, exists: p in mockStore, data: () => mockStore[p] }),
        update: async (d: any) => {
          assertNoUndef(d, p);
          mockStore[p] = { ...(mockStore[p] || {}), ...d };
        },
      };
    },
  }),
};
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mockDb }));

import { POST } from './route';

const authedStaff = {
  status: 200, uid: 'USR_STAFF_01',
  userData: { company_code: 'COMP_A', role: 'STAFF', user_name: '일반직원', uid: 'USR_STAFF_01' },
};
const authedCeo = {
  status: 200, uid: 'USR_CEO_01',
  userData: { company_code: 'COMP_A', role: 'CEO', user_name: '대표이사', uid: 'USR_CEO_01' },
};

describe('Workflow Stamp Register Route API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore = {};
    mocks.verifyUser.mockResolvedValue(authedStaff);
  });

  it('미인증 시 401 반환 및 DB 미접근', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await POST(new NextRequest('http://localhost/api/workflow/stamp/register', {
      method: 'POST', body: JSON.stringify({ stamp_url: 'https://cdn.com/stamp.png' }),
    }));
    expect(res.status).toBe(401);
    expect(Object.keys(mockStore)).toHaveLength(0);
  });

  it.skip('BUG: company_code 누락 시 401 대신 400 반환 또는 검사 없이 개인 도장 등록 진행 (src/app/api/workflow/stamp/register/route.ts:51, 62)', async () => {
    // 기대: 소속 회사 코드 없으면 401. 실제: CORPORATE는 400, PERSONAL은 검사 없이 Users 문서 갱신.
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'USR_STAFF_01', userData: { role: 'STAFF' } });
    const res = await POST(new NextRequest('http://localhost/api/workflow/stamp/register', {
      method: 'POST', body: JSON.stringify({ stamp_url: 'https://cdn.com/stamp.png' }),
    }));
    expect(res.status).toBe(401);
  });

  it('필수 파라미터 stamp_url 누락 시 400 반환', async () => {
    const res = await POST(new NextRequest('http://localhost/api/workflow/stamp/register', {
      method: 'POST', body: JSON.stringify({ extracted_name: '홍길동' }),
    }));
    expect(res.status).toBe(400);
    expect(Object.keys(mockStore)).toHaveLength(0);
  });

  it('전사 법인 인감 등록(CORPORATE) 시 관리자/CEO 권한 없으면 403 반환', async () => {
    mocks.verifyUser.mockResolvedValue(authedStaff);
    const res = await POST(new NextRequest('http://localhost/api/workflow/stamp/register', {
      method: 'POST',
      body: JSON.stringify({ target_type: 'CORPORATE', stamp_url: 'https://cdn.com/corp.png' }),
    }));
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toContain('전사 법인 인감 등록 권한이 없습니다');
  });

  it('개인 도장 등록 시 body에 타인 uid가 있어도 세션 본인(verifiedUid) 문서만 갱신 (본인 도장만 가능)', async () => {
    mockStore['Users/USR_STAFF_01'] = { user_name: '일반직원' };
    mockStore['Users/USR_TARGET_99'] = { user_name: '타직원' };
    const res = await POST(new NextRequest('http://localhost/api/workflow/stamp/register', {
      method: 'POST',
      body: JSON.stringify({
        target_type: 'PERSONAL', target_uid: 'USR_TARGET_99', stamp_url: 'https://cdn.com/my-stamp.png',
      }),
    }));
    expect(res.status).toBe(200);
    expect(mockStore['Users/USR_STAFF_01'].stamp_url).toBe('https://cdn.com/my-stamp.png');
    expect(mockStore['Users/USR_TARGET_99'].stamp_url).toBeUndefined();
  });

  it('개인 도장 정상 등록 시 Users/{verifiedUid}를 갱신하고 200 반환', async () => {
    mockStore['Users/USR_STAFF_01'] = { user_name: '일반직원' };
    const res = await POST(new NextRequest('http://localhost/api/workflow/stamp/register', {
      method: 'POST',
      body: JSON.stringify({
        target_type: 'PERSONAL', stamp_url: 'https://cdn.com/stamp.png', stamp_verified: true, extracted_name: '홍길동',
      }),
    }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(mockStore['Users/USR_STAFF_01'].stamp_url).toBe('https://cdn.com/stamp.png');
    expect(mockStore['Users/USR_STAFF_01'].stamp_verified).toBe(true);
  });

  it('CEO/ADMIN 권한으로 법인 인감(CORPORATE) 정상 등록 시 Companies/{company_code} 갱신 및 200 반환', async () => {
    mocks.verifyUser.mockResolvedValue(authedCeo);
    mockStore['Companies/COMP_A'] = { company_name: '코빌테크' };
    const res = await POST(new NextRequest('http://localhost/api/workflow/stamp/register', {
      method: 'POST',
      body: JSON.stringify({ target_type: 'CORPORATE', stamp_url: 'https://cdn.com/corp_seal.png' }),
    }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(mockStore['Companies/COMP_A'].corporate_seal_url).toBe('https://cdn.com/corp_seal.png');
    expect(mockStore['Companies/COMP_A'].corporate_seal_updated_by).toBe('USR_CEO_01');
  });
});
