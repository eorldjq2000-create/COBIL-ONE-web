/* eslint-disable no-restricted-syntax */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyTokenWithMfa: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyTokenWithMfa: mocks.verifyTokenWithMfa,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

import { POST } from './route';

interface DocSnapshot {
  exists: boolean;
  data: () => Record<string, unknown>;
}

function setupDb(
  getImpl: (col: string, id: string) => DocSnapshot,
  updateMock = vi.fn(),
  setMock = vi.fn()
) {
  const runTransaction = vi.fn(async (cb: (tx: {
    get: (ref: { parentName?: string; id: string }) => Promise<DocSnapshot>;
    update: typeof updateMock;
    set: typeof setMock;
  }) => Promise<unknown>) => cb({
    get: vi.fn().mockImplementation(async (ref: { parentName?: string; id: string }) => {
      return getImpl(ref.parentName || '', ref.id);
    }),
    update: updateMock,
    set: setMock,
  }));

  mocks.getAdminDb.mockReturnValue({
    collection: vi.fn((colName: string) => ({
      doc: vi.fn((id: string) => ({ id, parentName: colName })),
      where: vi.fn(() => ({})),
    })),
    runTransaction,
  });

  return { updateMock, setMock, runTransaction };
}

function createReq(code: string) {
  return new NextRequest('http://localhost:3000/api/companies/join', {
    method: 'POST',
    headers: { Authorization: 'Bearer valid-token' },
    body: JSON.stringify({ companyCode: code, agreeTerms: true, agreePrivacy: true }),
  });
}

describe('POST /api/companies/join - Membership Guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'user-123',
      decoded: { uid: 'user-123', email: 'user@cobil.com' },
      status: 200,
    });
  });

  it('다른 기업 플랜 회사 소속 -> 409 ALREADY_IN_COMPANY 및 쓰기 0건', async () => {
    const { updateMock, setMock } = setupDb((col, id) => {
      if (col === 'Users' && id === 'user-123') {
        return { exists: true, data: () => ({ company_code: 'COMP_A' }) };
      }
      if (col === 'Companies' && id === 'COMP_A') {
        return { exists: true, data: () => ({ planType: 'COMPANY_10', company_name: 'Corp A' }) };
      }
      if (col === 'Companies' && id === 'COMP_B') {
        return {
          exists: true,
          data: () => ({ planType: 'COMPANY_15', company_name: 'Corp B', currentStaffCount: 1 }),
        };
      }
      return { exists: false, data: () => ({}) };
    });

    const res = await POST(createReq('COMP_B'));
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.error).toBe('ALREADY_IN_COMPANY');
    expect(updateMock).not.toHaveBeenCalled();
    expect(setMock).not.toHaveBeenCalled();
  });

  it('같은 회사 재가입 -> 409 ALREADY_IN_COMPANY 및 쓰기 0건', async () => {
    const { updateMock, setMock } = setupDb((col, id) => {
      if (col === 'Users' && id === 'user-123') {
        return { exists: true, data: () => ({ company_code: 'COMP_B' }) };
      }
      if (col === 'Companies' && id === 'COMP_B') {
        return {
          exists: true,
          data: () => ({ planType: 'COMPANY_15', company_name: 'Corp B', currentStaffCount: 1 }),
        };
      }
      return { exists: false, data: () => ({}) };
    });

    const res = await POST(createReq('comp_b'));
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.error).toBe('ALREADY_IN_COMPANY');
    expect(updateMock).not.toHaveBeenCalled();
    expect(setMock).not.toHaveBeenCalled();
  });

  it('개인 플랜(PERSONAL) 회사 소속인 경우 가입 허용', async () => {
    const { updateMock, setMock } = setupDb((col, id) => {
      if (col === 'Users' && id === 'user-123') {
        return { exists: true, data: () => ({ company_code: 'COMP_SOLO' }) };
      }
      if (col === 'Companies' && id === 'COMP_SOLO') {
        return { exists: true, data: () => ({ planType: 'PERSONAL', company_name: 'Solo Trial' }) };
      }
      if (col === 'Companies' && id === 'COMP_B') {
        return {
          exists: true,
          data: () => ({ planType: 'COMPANY_15', company_name: 'Corp B', currentStaffCount: 1 }),
        };
      }
      return { exists: false, data: () => ({}) };
    });

    const res = await POST(createReq('COMP_B'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.companyName).toBe('Corp B');
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(setMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ company_code: 'COMP_B' }),
      { merge: true }
    );
  });

  it('소속 회사 없음 -> 가입 정상 허용', async () => {
    const { updateMock, setMock } = setupDb((col, id) => {
      if (col === 'Users' && id === 'user-123') {
        return { exists: true, data: () => ({ email: 'newbie@cobil.com' }) };
      }
      if (col === 'Companies' && id === 'COMP_B') {
        return {
          exists: true,
          data: () => ({ planType: 'COMPANY_15', company_name: 'Corp B', currentStaffCount: 2 }),
        };
      }
      return { exists: false, data: () => ({}) };
    });

    const res = await POST(createReq('COMP_B'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.companyName).toBe('Corp B');
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(setMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ company_code: 'COMP_B' }),
      { merge: true }
    );
  });
});
