import './hrTestSupport';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { network } from './hrTestSupport';
import { branchId, companyId, projectId } from './hrFixtures';
import { HrLeaveFormModal } from '../HrLeaveFormModal';

afterEach(cleanup);

function selfApi(status = 201) {
  const api = network();
  const base = api.fetcher;
  const self = vi.fn(async (_path: string, _init?: RequestInit) => Response.json(
    status < 400 ? { id: 'lr-1', status: 'SUBMITTED' } : { error: { code: 'LEAVE_TYPE_NOT_REQUESTABLE' } }, { status }));
  vi.stubGlobal('fetch', vi.fn(async (path: string | URL | Request, init?: RequestInit) =>
    new URL(String(path), 'https://example.test').pathname === '/api/v2/hr/me/leave-requests'
      ? self(String(path), init) : base(path, init)));
  return { api, self };
}

async function fill() {
  await screen.findByRole('option', { name: '기본 연차' });
  fireEvent.change(screen.getByLabelText('휴가 정책'), { target: { value: projectId } });
  fireEvent.change(screen.getByLabelText('시작일'), { target: { value: '2026-12-01' } });
  fireEvent.change(screen.getByLabelText('종료일'), { target: { value: '2026-12-01' } });
  fireEvent.change(screen.getByLabelText('사용 단위 (정책 기준)'), { target: { value: '1' } });
}

it('신청 모드는 본인 신청 경로로 employee_id 없이 한 번 보내고, 일반 휴가 행 쓰기는 0회, 성공하면 닫는다', async () => {
  const { api, self } = selfApi();
  const onSubmit = vi.fn();
  const onClose = vi.fn();
  render(<HrLeaveFormModal isOpen mode="submit" onClose={onClose} onSubmit={onSubmit} />);
  expect(screen.getByRole('dialog', { name: '휴가 신청' })).toBeTruthy();
  await fill();
  fireEvent.click(screen.getByRole('button', { name: '신청' }));
  await waitFor(() => expect(self).toHaveBeenCalledTimes(1));
  const [url, init] = self.mock.calls[0];
  expect(url).toBe('/api/v2/hr/me/leave-requests');
  expect(init?.method).toBe('POST');
  expect(JSON.parse(String(init?.body))).toEqual({ leave_policy_id: projectId, starts_on: '2026-12-01', ends_on: '2026-12-01', units: '1' });
  const headers = new Headers(init?.headers);
  expect(headers.get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/i);
  expect(headers.get('x-company-id')).toBe(companyId);
  expect(headers.get('x-branch-id')).toBe(branchId);
  expect(api.writes()).toHaveLength(0);
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(onSubmit).toHaveBeenCalledTimes(1);
});

it('본인 신청이 거부되면(403) 알림을 보이고 닫지 않는다', async () => {
  const { self } = selfApi(403);
  const onSubmit = vi.fn();
  const onClose = vi.fn();
  render(<HrLeaveFormModal isOpen mode="submit" onClose={onClose} onSubmit={onSubmit} />);
  await fill();
  fireEvent.click(screen.getByRole('button', { name: '신청' }));
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(self).toHaveBeenCalledTimes(1);
  expect(onClose).not.toHaveBeenCalled();
  expect(onSubmit).not.toHaveBeenCalled();
});

it.each(['draft', 'submit'] as const)('%s 모드 모두 신청할 수 없는 휴가 종류(무단결근)는 정책 목록에서 뺀다', async (mode) => {
  const { api } = selfApi();
  api.rows['leave-policies'].push({ ...api.rows['leave-policies'][0], id: '77777777-7777-4777-8777-777777777777',
    code: 'UNEXCUSED_ABSENCE', name: '무단결근' });
  render(<HrLeaveFormModal isOpen mode={mode} onClose={() => undefined} onSubmit={() => undefined} />);
  expect(await screen.findByRole('option', { name: '기본 연차' })).toBeTruthy();
  expect(screen.queryByRole('option', { name: '무단결근' })).toBeNull();
});
