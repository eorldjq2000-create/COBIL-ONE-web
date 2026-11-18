// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ServicePage from '../page';
import ServiceIntakeModal from '@/components/service/ServiceIntakeModal';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (k: string) => k, language: 'ko' }) }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: { uid: 'u-admin-1', role: 'admin', company_code: 'COMP-AS-100' }, currentViewBranchId: null }),
}));
vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-portal="true">{children}</div>,
}));

describe('Service Tickets UI (W4 Q-U8 v2)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;
  let alertSpy: any;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    alertSpy.mockRestore();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('renders service tickets from /api/v2/r/service-tickets with x-company-id header', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      const headers = new Headers(init?.headers);
      if (headers.get('x-company-id') !== 'COMP-AS-100') return jsonResponse({ error: 'UNAUTHORIZED_COMPANY' }, 401);
      if (url.includes('/api/v2/r/service-tickets')) return jsonResponse({ rows: [{ id: 'ticket-1', ticket_no: 'ST-2026-001', party_id: 'cust-1', item_id: 'item-motor-1', subject: '전자기판 과열 문제', status: 'RECEIVED', created_at: '2026-11-10T09:00:00Z' }] });
      if (url.includes('/api/service/tickets/stats')) return jsonResponse({ success: true, stats: { total_count: 1, recurrent_count: 0, recurrent_rate: 0, status_counts: { RECEIVED: 1, ASSIGNED: 0, IN_REPAIR: 0, DONE: 0, CLOSED: 0 }, symptom_breakdown: [{ symptom: '전자기판 과열 문제', count: 1 }] } });
      return jsonResponse({ error: 'NOT_FOUND' }, 404);
    });

    render(<ServicePage />);
    expect(await screen.findByText('ST-2026-001')).toBeTruthy();
    expect(screen.getByText('cust-1')).toBeTruthy();
    expect(screen.getByText('item-motor-1')).toBeTruthy();

    const v2Calls = fetchMock.mock.calls.filter(([u]) => String(u).includes('/api/v2/r/service-tickets'));
    expect(v2Calls.length).toBeGreaterThan(0);
    expect(new Headers(v2Calls[0][1]?.headers).get('x-company-id')).toBe('COMP-AS-100');
  });

  it('v2 AS 목록 호출에만 Supabase Bearer 를 붙인다', async () => {
    restoreAuth();
    restoreAuth = setAuthProviderForTest(fakeAuth('tok-svc').provider);
    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      const headers = new Headers(init?.headers);
      if (headers.get('x-company-id') !== 'COMP-AS-100') return jsonResponse({ error: 'UNAUTHORIZED_COMPANY' }, 401);
      if (url.includes('/api/v2/r/service-tickets')) return jsonResponse({ rows: [{ id: 'ticket-1', ticket_no: 'ST-2026-001', party_id: 'cust-1', item_id: 'item-motor-1', subject: '전자기판 과열 문제', status: 'RECEIVED', created_at: '2026-11-10T09:00:00Z' }] });
      if (url.includes('/api/service/tickets/stats')) return jsonResponse({ success: true, stats: { total_count: 1, recurrent_count: 0, recurrent_rate: 0, status_counts: { RECEIVED: 1, ASSIGNED: 0, IN_REPAIR: 0, DONE: 0, CLOSED: 0 }, symptom_breakdown: [{ symptom: '전자기판 과열 문제', count: 1 }] } });
      return jsonResponse({ error: 'NOT_FOUND' }, 404);
    });

    render(<ServicePage />);
    expect(await screen.findByText('ST-2026-001')).toBeTruthy();
    expect(screen.getByText('cust-1')).toBeTruthy();
    expect(screen.getByText('item-motor-1')).toBeTruthy();

    const v2Calls = fetchMock.mock.calls.filter(([u]) => String(u).includes('/api/v2/r/service-tickets'));
    expect(v2Calls.length).toBeGreaterThan(0);
    expect(new Headers(v2Calls[0][1]?.headers).get('Authorization')).toBe('Bearer tok-svc');

    const legacyCalls = fetchMock.mock.calls.filter(([u]) => String(u).includes('/api/service/tickets/stats'));
    if (legacyCalls.length > 0) expect(new Headers(legacyCalls[0][1]?.headers).get('Authorization')).toBeNull();
  });

  it('verifies warranty from /api/v2/r/warranty-contracts and sets IN_WARRANTY', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      const headers = new Headers(init?.headers);
      if (headers.get('x-company-id') !== 'COMP-AS-100') return jsonResponse({ error: 'FORBIDDEN' }, 403);
      if (url.includes('/api/v2/r/warranty-contracts')) {
        return jsonResponse({ rows: [{ id: 'wc-101', party_id: 'PT-100', item_id: 'IT-500', serial_id: 'SN-9999', status: 'ACTIVE' }] });
      }
      return jsonResponse({ error: 'NOT_FOUND' }, 404);
    });

    const onSubmit = vi.fn();
    render(<ServiceIntakeModal isOpen={true} onClose={() => {}} onSubmit={onSubmit} />);
    fireEvent.change(screen.getByPlaceholderText('품목 ID 입력'), { target: { value: 'IT-500' } });
    fireEvent.change(screen.getByPlaceholderText('시리얼 번호 입력 또는 스캔'), { target: { value: 'SN-9999' } });
    fireEvent.click(screen.getByText('보증 조회'));

    await waitFor(() => expect(screen.getByText('보증 중')).toBeTruthy());
    const warrantyCall = fetchMock.mock.calls.find(([u]) => String(u).includes('/api/v2/r/warranty-contracts'));
    expect(warrantyCall).toBeTruthy();
    expect(new Headers(warrantyCall![1]?.headers).get('x-company-id')).toBe('COMP-AS-100');
  });

  it('submits service ticket to POST /api/v2/r/service-tickets with Idempotency-Key and x-company-id', async () => {
    let capturedBody: any = null;
    let capturedHeaders: Headers | null = null;

    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      const method = (init?.method || 'GET').toUpperCase();
      const headers = new Headers(init?.headers);
      if (headers.get('x-company-id') !== 'COMP-AS-100') return jsonResponse({ error: 'UNAUTHORIZED' }, 401);
      if (url.includes('/api/v2/r/service-tickets') && method === 'POST') {
        capturedHeaders = headers;
        capturedBody = JSON.parse(String(init?.body || '{}'));
        return jsonResponse({ id: 'new-ticket-uuid', ticket_no: 'ST-999999', status: 'RECEIVED' }, 201);
      }
      if (url.includes('/api/v2/r/service-tickets')) return jsonResponse({ rows: [] });
      if (url.includes('/api/service/tickets/stats')) return jsonResponse({ success: true, stats: { total_count: 0, recurrent_count: 0, recurrent_rate: 0, status_counts: { RECEIVED: 0, ASSIGNED: 0, IN_REPAIR: 0, DONE: 0, CLOSED: 0 }, symptom_breakdown: [] } });
      return jsonResponse({ error: 'NOT_FOUND' }, 404);
    });

    render(<ServicePage />);
    fireEvent.click(screen.getByText('접수 등록'));
    fireEvent.change(screen.getByPlaceholderText('거래처 ID 입력'), { target: { value: 'CLIENT-NEW' } });
    fireEvent.change(screen.getByPlaceholderText('품목 ID 입력'), { target: { value: 'ITEM-NEW' } });
    fireEvent.change(screen.getByPlaceholderText('고객 고장 증상 상세 기술'), { target: { value: '모터 진동 소음 발생' } });
    fireEvent.click(screen.getAllByText('접수 등록').find((el) => el.getAttribute('type') === 'submit')!);

    await waitFor(() => expect(capturedBody).not.toBeNull());
    expect(capturedBody.party_id).toBe('CLIENT-NEW');
    expect(capturedBody.item_id).toBe('ITEM-NEW');
    expect(capturedBody.subject).toBe('모터 진동 소음 발생');
    expect((capturedHeaders as Headers | null)?.get('x-company-id')).toBe('COMP-AS-100');
    expect((capturedHeaders as Headers | null)?.get('Idempotency-Key')).toBeTruthy();
  });

  it('부품 출고 v2 실패 시 옛 /api/service 경로를 부르지 않는다', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      if (url.includes('/api/v2/r/service-tickets')) return jsonResponse({ rows: [{ id: 'ticket-assigned-1', ticket_no: 'ST-ASSIGNED-1', party_id: 'cust-1', item_id: 'item-1', status: 'ASSIGNED', parts: [] }] });
      if (url.includes('/api/service/tickets/stats')) return jsonResponse({ success: true, stats: { total_count: 1, recurrent_count: 0, recurrent_rate: 0, status_counts: { RECEIVED: 0, ASSIGNED: 1, IN_REPAIR: 0, DONE: 0, CLOSED: 0 }, symptom_breakdown: [] } });
      if (url.includes('/api/v2/service/tickets/ticket-assigned-1/parts')) return jsonResponse({ error: { code: 'INSUFFICIENT_STOCK', message: '재고가 부족합니다' } }, 409);
      return jsonResponse({ error: 'NOT_FOUND' }, 404);
    });

    render(<ServicePage />);
    expect(await screen.findByText('ST-ASSIGNED-1')).toBeTruthy();
    fireEvent.click(screen.getByText('ST-ASSIGNED-1'));

    expect(await screen.findByText('부품 추가 출고 (재고 자동 차감)')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('부품 ID'), { target: { value: 'part-uuid-1' } });
    fireEvent.click(screen.getByText('부품 출고 등록'));

    await waitFor(() => expect(alertSpy).toHaveBeenCalledTimes(1));
    expect(alertSpy).toHaveBeenCalledWith('재고가 부족합니다');
    const legacyPostCalls = fetchMock.mock.calls.filter(([u, init]) => String(u).startsWith('/api/service/tickets/') && (init?.method || 'GET').toUpperCase() === 'POST');
    expect(legacyPostCalls.length).toBe(0);
  });

  it('같은 부품 출고를 실패 뒤 재시도하면 같은 Idempotency-Key', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      if (url.includes('/api/v2/r/service-tickets')) return jsonResponse({ rows: [{ id: 'ticket-assigned-2', ticket_no: 'ST-ASSIGNED-2', party_id: 'cust-1', item_id: 'item-1', status: 'ASSIGNED', parts: [] }] });
      if (url.includes('/api/service/tickets/stats')) return jsonResponse({ success: true, stats: { total_count: 1, recurrent_count: 0, recurrent_rate: 0, status_counts: { RECEIVED: 0, ASSIGNED: 1, IN_REPAIR: 0, DONE: 0, CLOSED: 0 }, symptom_breakdown: [] } });
      if (url.includes('/api/v2/service/tickets/ticket-assigned-2/parts')) return jsonResponse({ error: { code: 'INSUFFICIENT_STOCK', message: '재고 부족' } }, 409);
      return jsonResponse({ error: 'NOT_FOUND' }, 404);
    });

    render(<ServicePage />);
    expect(await screen.findByText('ST-ASSIGNED-2')).toBeTruthy();
    fireEvent.click(screen.getByText('ST-ASSIGNED-2'));

    expect(await screen.findByText('부품 추가 출고 (재고 자동 차감)')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('부품 ID'), { target: { value: 'part-uuid-2' } });
    fireEvent.click(screen.getByText('부품 출고 등록'));
    await waitFor(() => expect(alertSpy).toHaveBeenCalledTimes(1));

    fireEvent.change(screen.getByPlaceholderText('부품 ID'), { target: { value: 'part-uuid-2' } });
    fireEvent.click(screen.getByText('부품 출고 등록'));
    await waitFor(() => expect(alertSpy).toHaveBeenCalledTimes(2));

    const partsCalls = fetchMock.mock.calls.filter(([u]) => String(u).includes('/api/v2/service/tickets/ticket-assigned-2/parts'));
    expect(partsCalls.length).toBe(2);
    const key1 = new Headers(partsCalls[0][1]?.headers).get('Idempotency-Key');
    const key2 = new Headers(partsCalls[1][1]?.headers).get('Idempotency-Key');
    expect(key1).toBeTruthy();
    expect(key1).toBe(key2);
  });
});
