import './hrTestSupport';
import { afterEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { network } from './hrTestSupport';
import { id } from './hrFixtures';
import EvaluationContent from '@/app/[lang]/hr/evaluation/components/EvaluationContent';
import MboContent from '@/app/[lang]/hr/mbo/components/MboContent';

afterEach(cleanup);
it('실제 평가 점수와 기간을 표시하고 응답의 임의 이름을 사용하지 않는다', async () => {
  const api = network();
  api.rows.evaluations[0].workerName = '가짜 평가자';
  render(<EvaluationContent />);
  await screen.findByText(/하반기 평가/);
  expect(screen.getByText(/업적.*35.00/)).toBeTruthy();
  expect(screen.queryByText(/가짜 평가자/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '평가 입력' }));
  fireEvent.change(screen.getByLabelText('업적 점수'), { target: { value: '50' } });
  fireEvent.change(screen.getByLabelText('역량 점수'), { target: { value: '0' } });
  fireEvent.click(screen.getByRole('button', { name: '평가 반영' }));
  await waitFor(() => expect(api.writes()).toHaveLength(1));
  api.expectWrite('/api/v2/r/evaluations/' + id, {
    achievement_score: '50', competency_score: '0', row_version: 3,
  }, 'PATCH');
});

it.each([
  ['SELF_PENDING', '자가평가 제출', 'self_score', 'MANAGER_PENDING'],
  ['MANAGER_PENDING', '부서장평가 제출', 'manager_score', 'EXECUTIVE_PENDING'],
  ['EXECUTIVE_PENDING', '임원 점수 제출', 'executive_score', 'COMPLETED'],
])('MBO %s 점수만 버전과 함께 저장한다', async (stage, label, field, next) => {
  const api = network();
  api.rows.evaluations[0].mbo_status = stage;
  api.rows.evaluations[0].self_comment = '목의 가짜 코멘트';
  render(<MboContent />);
  await screen.findByRole('button', { name: label });
  expect(screen.queryByText(/목의 가짜 코멘트/)).toBeNull();
  expect((screen.getByRole('button', { name: label }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('점수 (0~100)'), { target: { value: '0' } });
  fireEvent.click(screen.getByRole('button', { name: label }));
  await waitFor(() => expect(api.writes()).toHaveLength(1));
  api.expectWrite('/api/v2/r/evaluations/' + id, { [field]: '0', mbo_status: next, row_version: 3 }, 'PATCH');
});

it('확정된 평가에는 수정 버튼을 활성화하지 않는다', async () => {
  const api = network();
  api.rows.evaluations[0].status = 'FINALIZED';
  render(<EvaluationContent />);
  const button = await screen.findByRole('button', { name: '평가 입력' });
  expect((button as HTMLButtonElement).disabled).toBe(true);
  expect(api.writes()).toHaveLength(0);
});
