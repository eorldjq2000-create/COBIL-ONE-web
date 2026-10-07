import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  mockDb: { collection: vi.fn(), runTransaction: vi.fn() },
  checkViewPermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.mockDb }));
vi.mock('@/utils/permissions/serverPermissions', async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    checkViewPermission: mocks.checkViewPermission,
  };
});

import { POST } from './route';

const postReq = (action: string, payload: any) =>
  new NextRequest('http://localhost:3000/api/hr/education', {
    method: 'POST',
    body: JSON.stringify({ action, payload }),
  });

describe('/api/hr/education route permission tests', () => {
  const company_code = 'COMP-A';
  const mockSet = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mockSet.mockReset().mockResolvedValue(undefined);
    mocks.mockDb.collection.mockImplementation((col: string) => {
      if (col === 'Users') {
        return {
          doc: vi.fn().mockReturnValue({
            get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ company_code }) }),
          }),
        };
      }
      return {
        doc: vi.fn().mockReturnValue({
          collection: vi.fn().mockReturnValue({
            doc: vi.fn().mockReturnValue({ id: 'doc-new', set: mockSet }),
          }),
        }),
      };
    });
  });

  it('1. 권한표만 canViewHR true (개인 없음) → 403 + 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-caller',
      userData: { company_code, role: 'member' },
    });
    mocks.checkViewPermission.mockResolvedValue(true);

    const res = await POST(postReq('REGISTER_NEW_HIRE_EDUCATION', { employee_id: 'e1', duty_assignment_date: '2026-10-15' }));
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toBe('HR 관리 권한이 없습니다.');
    expect(mockSet).not.toHaveBeenCalled();
  });

  it('1-1. 개인 canViewHR true (custom_permissions: { canViewHR: true }) → 허용 (201) 및 mockSet 1회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-caller',
      userData: { company_code, role: 'member', custom_permissions: { canViewHR: true, canWriteHR: true } },
    });
    mocks.checkViewPermission.mockResolvedValue(true);

    const res = await POST(postReq('REGISTER_NEW_HIRE_EDUCATION', { employee_id: 'e1', duty_assignment_date: '2026-10-15' }));
    expect(res.status).toBe(201);
    expect(mockSet).toHaveBeenCalledTimes(1);
  });

  it('2. 판정 false·개인 없음 → 403 + 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-caller',
      userData: { company_code, role: 'member' },
    });
    mocks.checkViewPermission.mockResolvedValue(false);

    const res = await POST(postReq('REGISTER_NEW_HIRE_EDUCATION', { employee_id: 'e1', duty_assignment_date: '2026-10-15' }));
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toBe('HR 관리 권한이 없습니다.');
    expect(mockSet).not.toHaveBeenCalled();
  });

  it('3. permission_level: 80 만 있고 판정 false·개인 없음 → 403 + 쓰기 0회 (옛 우회 제거)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-caller',
      userData: { company_code, role: 'member', permission_level: 80 },
    });
    mocks.checkViewPermission.mockResolvedValue(false);

    const res = await POST(postReq('REGISTER_NEW_HIRE_EDUCATION', { employee_id: 'e1', duty_assignment_date: '2026-10-15' }));
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toBe('HR 관리 권한이 없습니다.');
    expect(mockSet).not.toHaveBeenCalled();
  });
});
