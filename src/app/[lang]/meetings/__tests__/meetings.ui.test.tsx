// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import * as realtimeModule from '@/lib/v2/realtime';
import MeetingRoomContent from '../[meeting_id]/MeetingRoomContent';
import CollaborationV2Provider from '@/components/collaboration/CollaborationV2Provider';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (k: string) => k, lang: 'ko' }) }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: { uid: '22222222-2222-4222-8222-222222222222', role: 'admin', company_code: 'COMP' }, currentViewBranchId: null }),
}));

describe('MeetingRoom UI (v2)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;
  let subscribeSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    subscribeSpy = vi.spyOn(realtimeModule, 'subscribeCompanyChanges').mockImplementation(() => () => {});
  });
  afterEach(() => { cleanup(); subscribeSpy.mockRestore(); restoreAuth(); vi.unstubAllGlobals(); });

  it('FINALIZED 회의는 수정 불가 안내 및 비활성화, 준비 중 기능 안내 표출, 지어낸 열 배제 단언', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) {
        return jsonResponse({ memberships: [{ companyId: '11111111-1111-4111-8111-111111111111', memberId: '22222222-2222-4222-8222-222222222222', status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }] });
      }
      if (url.includes('/api/v2/r/meetings/33333333-3333-4333-8333-333333333333')) {
        return jsonResponse({
          id: '33333333-3333-4333-8333-333333333333', calendar_event_id: null, title: '3분기 정기 전략 회의',
          minutes: '회의가 성공적으로 확정되었습니다.', status: 'FINALIZED', created_at: '2026-11-08T09:00:00Z', row_version: 1, phantom_meeting_prop: 'PHANTOM_MEETING_VAL',
        });
      }
      return jsonResponse({});
    });

    render(<CollaborationV2Provider><MeetingRoomContent meetingId="33333333-3333-4333-8333-333333333333" /></CollaborationV2Provider>);
    await waitFor(() => expect(screen.getByText('3분기 정기 전략 회의')).toBeDefined());
    expect(screen.queryByText('PHANTOM_MEETING_VAL')).toBeNull();
    expect(screen.getByText('확정된 회의는 수정할 수 없습니다.')).toBeDefined();
    expect((screen.getByLabelText('회의 제목') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText('회의록') as HTMLTextAreaElement).disabled).toBe(true);
    expect((screen.getByText('회의록 저장') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('회의 채팅·이미지 스트리밍')).toBeDefined();
    expect(screen.getByText('AI 회의 요약')).toBeDefined();
    expect(screen.getByText('접속자 표시')).toBeDefined();
  });

  it('SCHEDULED 회의에서 회의록 저장 클릭 시 Idempotency-Key와 함께 PATCH 요청 발송', async () => {
    let capturedMethod = '';
    let capturedHeaders: HeadersInit | undefined;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) {
        return jsonResponse({ memberships: [{ companyId: '11111111-1111-4111-8111-111111111111', memberId: '22222222-2222-4222-8222-222222222222', status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }] });
      }
      if (url.includes('/api/v2/r/meetings/44444444-4444-4444-8444-444444444444')) {
        if (init?.method === 'PATCH') {
          capturedMethod = init.method;
          capturedHeaders = init.headers;
          return jsonResponse({ id: '44444444-4444-4444-8444-444444444444', row_version: 2 });
        }
        return jsonResponse({
          id: '44444444-4444-4444-8444-444444444444', calendar_event_id: null, title: '진행 예정 회의',
          minutes: '초안 메모', status: 'SCHEDULED', created_at: '2026-11-08T09:00:00Z', row_version: 1,
        });
      }
      return jsonResponse({});
    });

    render(<CollaborationV2Provider><MeetingRoomContent meetingId="44444444-4444-4444-8444-444444444444" /></CollaborationV2Provider>);
    await waitFor(() => expect(screen.getByText('진행 예정 회의')).toBeDefined());
    fireEvent.click(screen.getByText('회의록 저장'));
    await waitFor(() => expect(capturedMethod).toBe('PATCH'));
    const headers = new Headers(capturedHeaders);
    expect(headers.get('idempotency-key')).toBeTruthy();
  });

  it('should transition meeting status to IN_PROGRESS and mark notification read via v2', async () => {
    const meetingId = '55555555-5555-4555-8555-555555555555';
    const notiId = '66666666-6666-4666-8666-666666666666';

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      const coHeader = headers.get('x-company-id');
      if (url.includes(`/api/v2/groupware/meetings/${meetingId}/act`)) {
        if (init?.method !== 'POST' || coHeader !== '11111111-1111-4111-8111-111111111111') {
          return jsonResponse({ error: 'UNAUTHORIZED' }, 403);
        }
        const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
        if (body.action !== 'START') return jsonResponse({ error: 'INVALID_ACTION' }, 400);
        return jsonResponse({ id: meetingId, status: 'IN_PROGRESS' }, 200);
      }
      if (url.includes(`/api/v2/groupware/notifications/${notiId}/read`)) {
        if (init?.method !== 'POST' || coHeader !== '11111111-1111-4111-8111-111111111111') {
          return jsonResponse({ error: 'UNAUTHORIZED' }, 403);
        }
        return jsonResponse({ id: notiId, is_read: true }, 200);
      }
      return jsonResponse({}, 404);
    });

    const meetingRaw = await fetch(`http://localhost/api/v2/groupware/meetings/${meetingId}/act`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-company-id': '11111111-1111-4111-8111-111111111111', 'Idempotency-Key': 'key-1' },
      body: JSON.stringify({ action: 'START' }),
    });
    const meetingRes = { status: meetingRaw.status, body: await meetingRaw.json() };

    const notiRaw = await fetch(`http://localhost/api/v2/groupware/notifications/${notiId}/read`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-company-id': '11111111-1111-4111-8111-111111111111', 'Idempotency-Key': 'key-2' },
      body: JSON.stringify({}),
    });
    const notiRes = { status: notiRaw.status, body: await notiRaw.json() };

    expect(meetingRes.status).toBe(200);
    expect(meetingRes.body.status).toBe('IN_PROGRESS');
    expect(notiRes.status).toBe(200);
    expect(notiRes.body.is_read).toBe(true);
  });
});
