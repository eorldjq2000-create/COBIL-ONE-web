import './hrTestSupport';
import { afterEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { network } from './hrTestSupport';
import { employeeId, id, projectId } from './hrFixtures';
import EducationComplianceWidget from '../EducationComplianceWidget';

afterEach(cleanup);
it('실제 교육 이수 목록을 표시하고 OCR 가짜 값을 사용하지 않는다', async () => {
  const api = network();
  api.rows['education-records'][0].ocr_parsed_data = { course_name: '없는 OCR 교육' };
  render(<EducationComplianceWidget />);
  await screen.findByText(/2026-11-01.*교육원/);
  expect(screen.queryByText('없는 OCR 교육')).toBeNull();
  expect(api.writes()).toHaveLength(0);
});

it('선택한 직원·교육과 메모를 교육 신청으로 저장한다', async () => {
  const api = network();
  render(<EducationComplianceWidget />);
  await screen.findByRole('option', { name: '현장 안전교육' });
  fireEvent.change(screen.getByLabelText('교육 대상 직원'), { target: { value: employeeId } });
  fireEvent.change(screen.getByLabelText('교육 과정'), { target: { value: projectId } });
  fireEvent.change(screen.getByLabelText('교육 메모'), { target: { value: '현장 교육' } });
  fireEvent.click(screen.getByRole('button', { name: '교육 신청' }));
  await waitFor(() => expect(api.writes()).toHaveLength(1));
  const registeredAt = JSON.parse(String(api.writes()[0][1]?.body)).registered_at;
  expect(Number.isNaN(Date.parse(registeredAt))).toBe(false);
  api.expectWrite('/api/v2/r/education-registrations', {
    employee_id: employeeId, education_id: projectId, registered_at: registeredAt, notes: '현장 교육',
  });
});

it.each([['교육 승인', 'APPROVED'], ['교육 반려', 'REJECTED']])('교육 신청 %s 요청을 한 번 전송한다', async (label, to) => {
  const api = network();
  render(<EducationComplianceWidget />);
  fireEvent.click(await screen.findByRole('button', { name: label }));
  await waitFor(() => expect(api.writes()).toHaveLength(1));
  api.expectWrite('/api/v2/r/education-registrations/' + id + '/transition', { from: 'APPLIED', to });
});
