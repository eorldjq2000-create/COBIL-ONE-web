// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import * as realtimeModule from '@/lib/v2/realtime';
import HelpdeskDetailModal from '../HelpdeskDetailModal';
import CollaborationV2Provider from '@/components/collaboration/CollaborationV2Provider';
import type { HelpdeskTicketRow } from '../helpdeskV2Types';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'ko' }),
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-portal="true">{children}</div>,
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: '22222222-2222-4222-8222-222222222222', role: 'admin', company_code: 'COMP' },
    currentViewBranchId: null,
  }),
}));

describe('HelpdeskDetailModal UI (v2)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;
  let subscribeSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    subscribeSpy = vi.spyOn(realtimeModule, 'subscribeCompanyChanges').mockImplementation(() => () => {});
  });

  afterEach(() => {
    cleanup();
    subscribeSpy.mockRestore();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('CLOSED 티켓은 댓글 입력 비활성화 안내 및 버튼 비활성, 지어낸 열 배제 단언', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{
            companyId: '11111111-1111-4111-8111-111111111111',
            memberId: '22222222-2222-4222-8222-222222222222',
            status: 'ACTIVE',
            validFrom: '2020-01-01',
            validTo: null,
          }],
        });
      }
      if (url.includes('/api/v2/r/helpdesk-comments')) {
        const headers = new Headers(init?.headers);
        if (headers.get('x-company-id') !== '11111111-1111-4111-8111-111111111111' || (init?.method && init.method !== 'GET')) {
          return new Response(JSON.stringify({ error: 'FORBIDDEN' }), { status: 403 });
        }
        return jsonResponse({
          rows: [{
            id: '33333333-3333-4333-8333-333333333333',
            ticket_id: '44444444-4444-4444-8444-444444444444',
            author_id: '22222222-2222-4222-8222-222222222222',
            body: '티켓이 종결 처리되었습니다.',
            is_internal: false,
            created_at: '2026-11-08T09:00:00Z',
            row_version: 1,
            phantom_comment_prop: 'PHANTOM_COMMENT_VAL',
          }],
          limit: 200, offset: 0,
        });
      }
      return jsonResponse({});
    });

    const closedTicket: HelpdeskTicketRow = {
      id: '44444444-4444-4444-8444-444444444444',
      ticket_no: 'HD-2026-0001',
      requester_id: '22222222-2222-4222-8222-222222222222',
      subject: '모니터 불량 교체 건',
      content: '화면이 깜빡거립니다.',
      priority: 'NORMAL',
      status: 'CLOSED',
      sla_due_at: null,
      created_at: '2026-11-08T08:00:00Z',
      row_version: 1,
    };

    render(
      <CollaborationV2Provider>
        <HelpdeskDetailModal ticket={closedTicket} isOpen={true} onClose={vi.fn()} onChanged={vi.fn()} />
      </CollaborationV2Provider>
    );

    await waitFor(() => {
      expect(screen.getByText('모니터 불량 교체 건')).toBeDefined();
      expect(screen.getByText('티켓이 종결 처리되었습니다.')).toBeDefined();
    });

    // 지어낸 열 배제 단언
    expect(screen.queryByText('PHANTOM_COMMENT_VAL')).toBeNull();

    // CLOSED 상태이므로 댓글 입력 안내 문구 및 비활성화 단언
    expect(screen.getByText('종결된 티켓은 댓글을 추가할 수 없습니다.')).toBeDefined();

    const textarea = screen.getByLabelText('댓글 내용') as HTMLTextAreaElement;
    expect(textarea.disabled).toBe(true);

    const submitBtn = screen.getByText('댓글 등록') as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);
  });

  it('OPEN 티켓에서 댓글 작성 시 Idempotency-Key와 함께 POST 요청 발송', async () => {
    let capturedMethod = '';
    let capturedHeaders: HeadersInit | undefined;
    let capturedBody: string | undefined;

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{
            companyId: '11111111-1111-4111-8111-111111111111',
            memberId: '22222222-2222-4222-8222-222222222222',
            status: 'ACTIVE',
            validFrom: '2020-01-01',
            validTo: null,
          }],
        });
      }
      if (url.includes('/api/v2/r/helpdesk-comments')) {
        const headers = new Headers(init?.headers);
        if (headers.get('x-company-id') !== '11111111-1111-4111-8111-111111111111') {
          return new Response(JSON.stringify({ error: 'FORBIDDEN' }), { status: 403 });
        }
        if (init?.method === 'POST') {
          capturedMethod = init.method;
          capturedHeaders = init.headers;
          capturedBody = typeof init.body === 'string' ? init.body : undefined;
          return jsonResponse({
            id: '55555555-5555-4555-8555-555555555555',
            row_version: 1,
          });
        }
        return jsonResponse({ rows: [], limit: 200, offset: 0 });
      }
      return jsonResponse({});
    });

    const openTicket: HelpdeskTicketRow = {
      id: '44444444-4444-4444-8444-444444444444',
      ticket_no: 'HD-2026-0002',
      requester_id: '22222222-2222-4222-8222-222222222222',
      subject: '오픈 티켓 문의',
      content: '추가 확인 필요합니다.',
      priority: 'HIGH',
      status: 'OPEN',
      sla_due_at: null,
      created_at: '2026-11-08T08:00:00Z',
      row_version: 1,
    };

    render(
      <CollaborationV2Provider>
        <HelpdeskDetailModal ticket={openTicket} isOpen={true} onClose={vi.fn()} onChanged={vi.fn()} />
      </CollaborationV2Provider>
    );

    await waitFor(() => {
      expect(screen.getByText('오픈 티켓 문의')).toBeDefined();
    });

    const textarea = screen.getByLabelText('댓글 내용') as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: '새로운 확인 댓글입니다.' } });

    fireEvent.click(screen.getByText('댓글 등록'));

    await waitFor(() => {
      expect(capturedMethod).toBe('POST');
    });

    const headers = new Headers(capturedHeaders);
    expect(headers.get('idempotency-key')).toBeTruthy();
    expect(capturedBody).toContain('새로운 확인 댓글입니다.');
  });
});
