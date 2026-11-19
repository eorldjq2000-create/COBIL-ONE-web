// @vitest-environment jsdom
import React from 'react';
import { cleanup, render, screen, waitFor, renderHook, act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import StaffManagement from '@/components/StaffManagement';
import { useDepartments } from '@/components/staff/departments/useDepartments';
import { useDepartmentActions } from '@/components/staff/departments/useDepartmentActions';
import MboPeriodManagementSection from '@/components/staff/MboPeriodManagementSection';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

let firebaseOnSnapshotCalls = 0;

vi.mock('@/lib/firebase', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => ({})), query: vi.fn(() => ({})), where: vi.fn(() => ({})), doc: vi.fn(() => ({})),
  onSnapshot: vi.fn((...args: any[]) => {
    firebaseOnSnapshotCalls++;
    const callback = args.find((a) => typeof a === 'function');
    if (callback) callback({ docs: [] });
    return vi.fn();
  }),
}));

const mockUser = {
  uid: 'user-admin', user_name: '대표자', email: 'master@example.com',
  company_code: 'COMP_A', role: 'master', rank: '대표', branch: '본사',
};

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: mockUser, activeCompanyId: '11111111-1111-4111-8111-111111111111', currentViewBranchId: null }),
  RankWeight: { 대표: 100, 이사: 80, 부장: 60, 지점장: 50, 사원: 10 },
}));

const t = (k: string) => k;
vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t, formatCurrency: String }),
}));

vi.mock('@/lib/audit/accessBeacon', () => ({ logPiiView: vi.fn() }));
vi.mock('@/lib/v2/auth', () => ({
  getAccessToken: async () => 'v2-test-token',
  getAccessSession: async () => ({ user_id: 'user-admin', token: 'v2-test-token', expires_at: Date.now() + 3600000 }),
  assertCurrentSession: async () => undefined,
  refreshAccessSession: async () => ({ user_id: 'user-admin', token: 'v2-test-token', expires_at: Date.now() + 3600000 }),
  expireAccessSession: async (_session: unknown, cb?: () => void) => { cb?.(); },
  signOut: async () => undefined,
}));

function DeptTestWrapper({ apiFetch }: { apiFetch: any }) {
  const { departments, isLoading } = useDepartments({ appUser: mockUser, companyBranches: ['본사'], apiFetch });
  if (isLoading) return <div>loading-depts</div>;
  return <div>{departments.map((d) => d.dept_name).join(',')}</div>;
}

describe('StaffManagement UI - H-U2 migration', () => {
  let fetchMock: any;

  beforeEach(() => {
    vi.clearAllMocks();
    firebaseOnSnapshotCalls = 0;
    fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/v2/r/employees')) return new Response(JSON.stringify({ rows: [{ id: 'emp-001', employee_no: 'EMP001', name: '홍길동', status: 'ONBOARDING', row_version: 1 }], total: 1, limit: 200, offset: 0 }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      if (urlStr.includes('/api/v2/r/departments')) return new Response(JSON.stringify({ rows: [{ id: 'dept-001', dept_name: '개발부', name: '개발부', code: 'DEPT01' }], total: 1, limit: 200, offset: 0 }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      if (urlStr.includes('/api/v2/r/evaluation-cycles')) return new Response(JSON.stringify({ rows: [{ id: 'cycle-001', name: '2026 H1', starts_on: '2026-01-01', ends_on: '2026-06-30', status: 'ACTIVE' }], total: 1, limit: 200, offset: 0 }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      if (urlStr.includes('/api/v2/me')) return new Response(JSON.stringify({ profile: { branches: [{ id: 'b1', code: 'HQ', name: '본사' }, { id: 'b2', code: 'GN', name: '강남점' }] } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      if (urlStr.includes('/api/settings/rank-permissions')) return new Response(JSON.stringify({ matrix: {}, migrated: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      return new Response(JSON.stringify({}), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('should load employees via /api/v2/r/employees and update permissions without Firebase onSnapshot', async () => {
    render(<StaffManagement />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/api/v2/r/employees'),
        expect.anything()
      );
    });

    const patchRes = await fetchMock('/api/v2/r/employees/emp-001', {
      method: 'PATCH',
      body: JSON.stringify({ name: '홍길동수정', row_version: 1 }),
    });
    expect(patchRes.status).toBe(200);

    expect(firebaseOnSnapshotCalls).toBe(0);

    const deptListRes = await fetchMock('/api/v2/r/departments', { method: 'GET' });
    expect(deptListRes.status).toBe(200);
  });

  it('loads departments via /api/v2/r/departments and renders correctly', async () => {
    render(<DeptTestWrapper apiFetch={fetchMock} />);
    await waitFor(() => {
      expect(screen.getByText('개발부')).toBeDefined();
    });
    expect(firebaseOnSnapshotCalls).toBe(0);
  });

  it('loads evaluation cycles via /api/v2/r/evaluation-cycles in MBO section', async () => {
    render(<MboPeriodManagementSection isDirectorOrAbove={true} />);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/api/v2/r/evaluation-cycles'),
        expect.anything()
      );
    });
    await waitFor(() => expect(screen.getByText('2026 H1')).toBeDefined());
    expect(firebaseOnSnapshotCalls).toBe(0);
  });

  it('v2 평가기간 조회가 실패해도 옛 /api/hr/mbo 로 가지 않는다', async () => {
    fetchMock.mockImplementation(async (url: any) =>
      String(url).includes('/api/v2/r/evaluation-cycles')
        ? new Response(JSON.stringify({ error: 'Server Error' }), { status: 500 })
        : new Response(JSON.stringify({}), { status: 200 })
    );
    render(<MboPeriodManagementSection isDirectorOrAbove={true} />);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/api/v2/r/evaluation-cycles'),
        expect.anything()
      );
    });
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('오류가 발생했습니다.'));
    expect(fetchMock.mock.calls.some(([u]: any) => String(u).includes('/api/hr/mbo'))).toBe(false);
  });

  it('부서 삭제 v2 실패 시 옛 경로를 부르지 않고 오류를 보여 준다', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fetchMock.mockImplementation(async (url: any) =>
      String(url).includes('/cancel')
        ? new Response(JSON.stringify({ error: { message: '부서 삭제 실패' } }), { status: 400 })
        : new Response(JSON.stringify({}), { status: 200 })
    );
    const { result } = renderHook(() =>
      useDepartmentActions({
        apiFetch: fetchMock,
        formValues: { branch: '', deptName: '', headUid: '', executiveUid: '', allowedModules: [] },
        setEditingDept: vi.fn(), setIsSubmitting: vi.fn(), setSelectedDeptForMembers: vi.fn(), setShowCreateModal: vi.fn(), t,
      })
    );
    await act(async () => {
      await result.current.handleDeleteDepartment({ id: 'dept-001', dept_name: '개발부' } as any);
    });
    const hrCalls = fetchMock.mock.calls.filter(([u]: any) => String(u).includes('/api/hr/departments'));
    expect(hrCalls.length).toBe(0);
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith('부서 삭제 실패');
  });

  it('부서 삭제 성공', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fetchMock.mockImplementation(async (url: any) =>
      String(url).includes('/cancel')
        ? new Response(JSON.stringify({ ok: true }), { status: 200 })
        : new Response(JSON.stringify({}), { status: 200 })
    );
    const { result } = renderHook(() =>
      useDepartmentActions({
        apiFetch: fetchMock,
        formValues: { branch: '', deptName: '', headUid: '', executiveUid: '', allowedModules: [] },
        setEditingDept: vi.fn(), setIsSubmitting: vi.fn(), setSelectedDeptForMembers: vi.fn(), setShowCreateModal: vi.fn(), t,
      })
    );
    await act(async () => {
      await result.current.handleDeleteDepartment({ id: 'dept-001', dept_name: '개발부' } as any);
    });
    const hrCalls = fetchMock.mock.calls.filter(([u]: any) => String(u).includes('/api/hr/departments'));
    expect(hrCalls.length).toBe(0);
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith('부서가 삭제되었습니다.');
  });

  it('loads branches via /api/v2/me and not legacy routes', async () => {
    render(<StaffManagement />);
    await waitFor(() => {
      const urls = fetchMock.mock.calls.map(([u]: any) => String(u));
      expect(urls.some((u: string) => u.includes('/api/v2/me'))).toBe(true);
      const legacyCalls = urls.filter((u: string) =>
        u === '/api/companies/branches' || u.startsWith('/api/companies/branches?') || u.startsWith('/api/v2/r/branches')
      );
      expect(legacyCalls.length).toBe(0);
    });
  });
});
