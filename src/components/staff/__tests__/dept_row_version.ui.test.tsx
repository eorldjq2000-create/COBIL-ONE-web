// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { useDepartments } from '@/components/staff/departments/useDepartments';
import { useDepartmentActions } from '@/components/staff/departments/useDepartmentActions';

afterEach(() => cleanup());

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });

describe('PGR126 부서 row_version', () => {
  it('부서 목록은 응답의 row_version 을 버리지 않는다', async () => {
    const apiFetch = vi.fn(async () => json({ rows: [{ id: 'dept-001', name: '개발부', row_version: '3' }], total: 1, limit: 200, offset: 0 }));
    const { result } = renderHook(() => useDepartments({ appUser: { company_code: 'C1', role: 'master' } as any, companyBranches: ['본사'], apiFetch }));
    await waitFor(() => expect(result.current.departments).toHaveLength(1));
    expect(result.current.departments[0].row_version).toBe('3');
  });

  it('부서 수정은 행의 row_version 을 그대로 보낸다', async () => {
    const apiFetch = vi.fn(async () => json({ id: 'dept-001', row_version: '4' }));
    const { result } = renderHook(() =>
      useDepartmentActions({
        apiFetch,
        formValues: { branch: '', deptName: '개발2부', headUid: '', executiveUid: '', allowedModules: [] },
        setEditingDept: vi.fn(), setIsSubmitting: vi.fn(), setSelectedDeptForMembers: vi.fn(), setShowCreateModal: vi.fn(), t: (k: string) => k,
      })
    );
    await act(async () => {
      await result.current.handleUpdateDepartment({ preventDefault: vi.fn() } as any, { id: 'dept-001', dept_name: '개발부', branch: '', head_uid: null, member_uids: [], row_version: '3' });
    });
    expect(apiFetch).toHaveBeenCalledTimes(1);
    const [url, init] = apiFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v2/r/departments/dept-001');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(String(init.body))).toEqual({ name: '개발2부', head_member_id: null, row_version: '3' });
  });
});
