import './hrTestSupport';
import { afterEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { network } from './hrTestSupport';
import { id, projectId } from './hrFixtures';
import RecruitingContent from '@/app/[lang]/hr/recruiting/components/RecruitingContent';
import RecruitingLogsContent from '@/app/[lang]/hr/recruiting/logs/components/RecruitingLogsContent';

afterEach(cleanup);
async function selectPosting() {
  await screen.findByRole('option', { name: '품질 담당 채용' });
  fireEvent.change(screen.getByLabelText('채용 공고'), { target: { value: projectId } });
  await screen.findByText(/010-\*\*\*\*-1234/);
}

it.each([
  ['APPLIED', 'SCREENING'], ['SCREENING', 'INTERVIEW'], ['INTERVIEW', 'OFFERED'],
  ['OFFERED', 'HIRED'], ['OFFERED', 'REJECTED'], ['OFFERED', 'WITHDRAWN'],
])('지원서 %s → %s만 한 번 요청하고 지원자 성명을 만들지 않는다', async (from, to) => {
  const api = network();
  api.rows.applications[0].status = from;
  api.rows.candidates[0].name = '원문 성명 누출';
  api.rows.candidates[0].email = 'private@example.com';
  render(<RecruitingContent />);
  await selectPosting();
  expect(screen.queryByText(/원문 성명 누출|private@example.com/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '단계 변경: ' + to }));
  await waitFor(() => expect(api.writes()).toHaveLength(1));
  api.expectWrite('/api/v2/r/applications/' + id + '/transition', { from, to });
});

it('공고 입력을 실제 다섯 필드로 저장한다', async () => {
  const api = network();
  render(<RecruitingContent />);
  await screen.findByRole('option', { name: '품질 담당 채용' });
  for (const [label, value] of [
    ['공고 번호', 'JOB-2'], ['공고 제목', '신입 채용'], ['게시일', '2026-11-08'],
    ['마감일', '2026-11-30'], ['개인정보 고지 버전', 'v2'],
  ]) fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: '공고 기본정보 저장' }));
  await waitFor(() => expect(api.writes()).toHaveLength(1));
  api.expectWrite('/api/v2/r/job-postings', { posting_no: 'JOB-2', title: '신입 채용',
    opened_on: '2026-11-08', closes_on: '2026-11-30', privacy_notice_version: 'v2' });
});

it('단계 변경 실패를 성공으로 처리하지 않는다', async () => {
  const api = network();
  api.fail.resource = 'applications';
  api.fail.writesOnly = true;
  render(<RecruitingContent />);
  await selectPosting();
  fireEvent.click(screen.getByRole('button', { name: '단계 변경: SCREENING' }));
  await screen.findByRole('alert');
  expect(api.rows.applications[0].status).toBe('APPLIED');
  expect(api.writes()).toHaveLength(1);
});

it('다운로드 감사의 실제 열만 표시한다', async () => {
  const api = network();
  api.rows['download-logs'][0].downloadedBy = '가짜 담당자';
  render(<RecruitingLogsContent />);
  await screen.findByText('2026. 11. 8. 오전 9:00:00');
  expect(screen.queryByText('가짜 담당자')).toBeNull();
  expect((screen.getByRole('button', { name: /엑셀 내보내기/ }) as HTMLButtonElement).disabled).toBe(true);
  expect(api.writes()).toHaveLength(0);
});
