// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { DepartmentFormModal } from '@/components/staff/departments/DepartmentFormModal';

afterEach(() => cleanup());

const staff = [
  { uid: 'emp-1', member_id: 'mem-1', user_name: '김부장', email: 'a@x.test', role: 'staff', rank: '부장', branch: '본사' },
  { uid: 'emp-2', member_id: null, user_name: '박사원', email: 'b@x.test', role: 'user', rank: '사원', branch: '본사' },
] as any[];

const renderForm = () =>
  render(
    <DepartmentFormModal
      appUser={{ role: 'master', branch: '본사' }}
      companyBranches={['본사']}
      department={null}
      formValues={{ branch: '본사', deptName: '', headUid: '', executiveUid: '', allowedModules: [] }}
      isBranchManager={false}
      isSubmitting={false}
      mode="create"
      onChange={vi.fn()}
      onClose={vi.fn()}
      onSubmit={vi.fn()}
      onToggleModule={vi.fn()}
      staff={staff}
      t={(k: string) => k}
    />
  );

describe('PGR138 부서장 선택값은 회원 id', () => {
  it('부서장 select 값은 회원 id 이고 회원 id 없는 직원은 빠진다', () => {
    renderForm();
    const head = document.getElementById('department-head-select') as HTMLSelectElement;
    expect(Array.from(head.options).map((o) => o.value)).toEqual(['', 'mem-1']);
  });

  it('담당 임원 select 는 지금처럼 직원 id 를 쓴다(저장 안 되는 표시용)', () => {
    renderForm();
    const exec = document.getElementById('department-executive-select') as HTMLSelectElement;
    expect(Array.from(exec.options).map((o) => o.value)).toEqual(['', 'emp-1', 'emp-2']);
  });
});
