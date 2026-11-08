import './hrTestSupport';
import { afterEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { network } from './hrTestSupport';
import { id, memberId, projectId, taskId } from './hrFixtures';
import { toKstDateString } from '@/lib/kst';
import WbsTimesheetContent from '@/app/[lang]/hr/wbs-timesheet/components/WbsTimesheetContent';

afterEach(cleanup);
it('계획 90분·실적 45분을 시간으로 표시하고 가짜 시간 필드를 무시한다', async () => {
  const api = network();
  api.rows['project-tasks'][0].planned_hours = 999;
  render(<WbsTimesheetContent />);
  await screen.findByText(/현장 점검.*1.5시간/);
  expect(screen.getByText('실적: 0.75시간')).toBeTruthy();
  expect(screen.queryByText(/999/)).toBeNull();
});

it('WBS 과제의 계획 시간을 분으로 저장한다', async () => {
  const api = network();
  render(<WbsTimesheetContent />);
  await screen.findByRole('option', { name: '현장 프로젝트' });
  fireEvent.change(screen.getByLabelText('프로젝트'), { target: { value: projectId } });
  fireEvent.change(screen.getByLabelText('과제명'), { target: { value: '검수' } });
  fireEvent.change(screen.getByLabelText('담당자'), { target: { value: memberId } });
  fireEvent.change(screen.getByLabelText('계획 공수 (시간)'), { target: { value: '1.5' } });
  fireEvent.click(screen.getByRole('button', { name: '과제 등록' }));
  await waitFor(() => expect(api.writes()).toHaveLength(1));
  api.expectWrite('/api/v2/r/project-tasks', {
    project_id: projectId, title: '검수', assignee_id: memberId, planned_minutes: 90,
  });
});

it('실적 0.75시간을 실제 회원·과제와 45분으로 저장한다', async () => {
  const api = network();
  render(<WbsTimesheetContent />);
  await screen.findByText(/현장 점검/);
  fireEvent.change(screen.getByLabelText('추가 투입 시간'), { target: { value: '0.75' } });
  fireEvent.click(screen.getByRole('button', { name: '공수 기록' }));
  await waitFor(() => expect(api.writes()).toHaveLength(1));
  api.expectWrite('/api/v2/r/timesheets', {
    member_id: memberId, project_id: projectId, project_task_id: taskId, work_date: toKstDateString(), minutes: 45,
  });
});

it.each([['DRAFT', '제출', 'SUBMITTED'], ['SUBMITTED', '공수 승인', 'APPROVED']])(
  '타임시트 %s에서 한 번 전이한다', async (status, label, to) => {
    const api = network();
    api.rows.timesheets[0].status = status;
    render(<WbsTimesheetContent />);
    fireEvent.click(await screen.findByRole('button', { name: label }));
    await waitFor(() => expect(api.writes()).toHaveLength(1));
    api.expectWrite('/api/v2/r/timesheets/' + id + '/transition', { from: status, to });
  });

it('분으로 표현되지 않는 시간은 전송하지 않는다', async () => {
  const api = network();
  render(<WbsTimesheetContent />);
  await screen.findByText(/현장 점검/);
  fireEvent.change(screen.getByLabelText('추가 투입 시간'), { target: { value: '0.001' } });
  fireEvent.submit(screen.getByRole('button', { name: '공수 기록' }).closest('form')!);
  await screen.findByRole('alert');
  expect(api.writes()).toHaveLength(0);
});
