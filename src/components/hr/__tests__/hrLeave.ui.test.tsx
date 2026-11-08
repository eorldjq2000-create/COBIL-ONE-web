import './hrTestSupport';
import { afterEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { network } from './hrTestSupport';
import { employeeId, id, projectId } from './hrFixtures';
import { HrLeaveFormModal } from '../HrLeaveFormModal';
import { HrLeaveTab } from '../HrLeaveTab';

afterEach(cleanup);
const props = {
  leaves: [], leaveMonth: '2026-11', setLeaveMonth: () => undefined, branchFilter: '',
  setBranchFilter: () => undefined, uniqueBranches: [], visibleBranches: [],
  effectiveBranchFilter: null, expandedBranches: {}, toggleBranch: () => undefined, isDirectorOrAbove: true,
};

it('휴가 정책을 선택하고 입력한 사용 단위로 초안 한 번을 만든다', async () => {
  const api = network();
  api.rows['leave-policies'][0].mode = '가짜 정책 모드';
  render(<HrLeaveFormModal isOpen onClose={() => undefined} onSubmit={() => undefined} />);
  await screen.findByRole('option', { name: '기본 연차' });
  expect(screen.queryByText('가짜 정책 모드')).toBeNull();
  fireEvent.change(screen.getByLabelText('휴가 정책'), { target: { value: projectId } });
  fireEvent.change(screen.getByLabelText('시작일'), { target: { value: '2026-11-09' } });
  fireEvent.change(screen.getByLabelText('종료일'), { target: { value: '2026-11-10' } });
  fireEvent.change(screen.getByLabelText('사용 단위 (정책 기준)'), { target: { value: '1.5' } });
  fireEvent.click(screen.getByRole('button', { name: '초안 저장' }));
  await waitFor(() => expect(api.writes()).toHaveLength(1));
  api.expectWrite('/api/v2/r/leave-requests', {
    employee_id: employeeId, leave_policy_id: projectId, starts_on: '2026-11-09', ends_on: '2026-11-10', units: '1.5',
  });
});

it.each([['DRAFT', '제출', 'SUBMITTED'], ['SUBMITTED', '승인', 'APPROVED'], ['SUBMITTED', '반려', 'REJECTED']])(
  '휴가 %s에서 %s를 올바른 본문으로 전이한다', async (from, label, to) => {
    const api = network();
    api.rows['leave-requests'][0].status = from;
    api.rows['leave-requests'][0].reason = '가짜 사유';
    render(<HrLeaveTab {...props} />);
    fireEvent.click(await screen.findByRole('button', { name: label }));
    await waitFor(() => expect(api.writes()).toHaveLength(1));
    api.expectWrite('/api/v2/r/leave-requests/' + id + '/transition', { from, to });
    expect(screen.queryByText('가짜 사유')).toBeNull();
  });
