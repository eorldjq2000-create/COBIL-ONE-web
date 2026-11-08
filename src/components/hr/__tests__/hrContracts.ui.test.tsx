import './hrTestSupport';
import { afterEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { network } from './hrTestSupport';
import { employeeId } from './hrFixtures';
import ContractsContent from '@/app/[lang]/hr/contracts/components/ContractsContent';

afterEach(cleanup);
it('계약 목록의 실제 직원 이름을 표시하고 임금·서명은 준비 중으로 둔다', async () => {
  const api = network();
  api.rows['employment-contracts'][0].employee_name = '지어낸 이름';
  api.rows['employment-contracts'][0].wage_amount = 9999999;
  render(<ContractsContent />);
  await screen.findByText(/홍직원.*정규직/);
  expect(screen.queryByText(/지어낸 이름|9999999/)).toBeNull();
  expect((screen.getByRole('button', { name: '계약 기본정보 저장' }) as HTMLButtonElement).disabled).toBe(true);
  for (const button of screen.getAllByRole('button', { name: /준비 중/ })) {
    expect((button as HTMLButtonElement).disabled).toBe(true);
  }
  expect(api.writes()).toHaveLength(0);
});

it('계약 기본정보를 선택한 직원 UUID로 한 번 저장한다', async () => {
  const api = network();
  render(<ContractsContent />);
  await screen.findByText(/홍직원.*정규직/);
  fireEvent.change(screen.getByLabelText('직원'), { target: { value: employeeId } });
  fireEvent.change(screen.getByLabelText('계약 유형'), { target: { value: '계약직' } });
  fireEvent.change(screen.getByLabelText('시작일'), { target: { value: '2026-11-09' } });
  fireEvent.click(screen.getByRole('button', { name: '계약 기본정보 저장' }));
  await waitFor(() => expect(api.writes()).toHaveLength(1));
  api.expectWrite('/api/v2/r/employment-contracts', {
    employee_id: employeeId, starts_on: '2026-11-09', ends_on: null, contract_type: '계약직',
  });
});
