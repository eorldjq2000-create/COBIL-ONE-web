import './hrTestSupport';
import { afterEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { network } from './hrTestSupport';
import { id } from './hrFixtures';
import { HrLeaveFormModal } from '../HrLeaveFormModal';
import { HrLeaveTab } from '../HrLeaveTab';

afterEach(cleanup);
const props = {
  leaves: [], leaveMonth: '2026-11', setLeaveMonth: () => undefined, branchFilter: '',
  setBranchFilter: () => undefined, uniqueBranches: [], visibleBranches: [],
  effectiveBranchFilter: null, expandedBranches: {}, toggleBranch: () => undefined, isDirectorOrAbove: true,
};

it('닫힌 신청 창은 아무 요청도 하지 않고 그리지 않는다', async () => {
  const api = network();
  render(<HrLeaveFormModal isOpen={false} onClose={() => undefined} onSubmit={() => undefined} />);
  await new Promise(resolve => setTimeout(resolve, 20));
  expect(api.fetcher).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).toBeNull();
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
