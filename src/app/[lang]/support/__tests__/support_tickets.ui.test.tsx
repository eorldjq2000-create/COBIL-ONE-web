// @vitest-environment jsdom
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SupportContent from '../components/SupportContent';
import SystemNoticesContent from '@/app/[lang]/system-notices/components/SystemNoticesContent';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: {
      uid: 'u-test-1234',
      email: 'user@example.com',
      company_code: 'COMP-TEST',
      user_name: '테스터',
    },
  }),
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-portal="true">{children}</div>,
}));

vi.mock('@/components/common/confirm/useConfirm', () => ({
  useConfirm: () => vi.fn().mockResolvedValue(true),
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Z-U5: 고객지원 및 시스템 공지사항 v2 연동 (support_tickets.ui)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let lastTicketPostHeaders: Record<string, string> = {};
  let lastTicketPostStatus = 0;
  let lastNoticesGetStatus = 0;
  let lastNoticesBody: any = null;

  beforeEach(() => {
    fetchMock.mockReset();
    lastTicketPostHeaders = {};
    lastTicketPostStatus = 0;
    lastNoticesGetStatus = 0;
    lastNoticesBody = null;

    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      const method = (init?.method || 'GET').toUpperCase();
      const headers = new Headers(init?.headers);
      const companyId = headers.get('x-company-id');

      // 가짜 fetch 방지: x-company-id 헤더 검증
      if (companyId !== 'COMP-TEST') {
        return jsonResponse({ error: 'UNAUTHORIZED_COMPANY' }, 403);
      }

      if (url.includes('/api/v2/operations/support')) {
        if (method === 'POST') {
          const rawHeaders: Record<string, string> = {};
          headers.forEach((val, key) => { rawHeaders[key] = val; });
          lastTicketPostHeaders = rawHeaders;
          const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
          if (!body.subject || !body.content) {
            lastTicketPostStatus = 400;
            return jsonResponse({ error: 'INVALID_INPUT' }, 400);
          }
          lastTicketPostStatus = 201;
          return jsonResponse({
            ticket: {
              id: 'ticket-uuid-1',
              ticket_no: 'HD-20261110-A1B2C3',
              subject: body.subject,
              content: body.content,
              status: 'OPEN',
              created_at: new Date().toISOString(),
            },
          }, 201);
        }

        if (method === 'GET') {
          return jsonResponse({
            tickets: [
              {
                id: 'ticket-uuid-1',
                ticket_no: 'HD-20261110-A1B2C3',
                subject: 'ERP 로그인 문의',
                content: '로그인이 안 됩니다.',
                status: 'OPEN',
                created_at: new Date().toISOString(),
              },
            ],
          }, 200);
        }

        return jsonResponse({ error: 'METHOD_NOT_ALLOWED' }, 405);
      }

      if (url.includes('/api/v2/operations/notices')) {
        if (method === 'GET') {
          lastNoticesGetStatus = 200;
          lastNoticesBody = {
            notices: [
              {
                id: 'notice-uuid-1',
                title: '시스템 정기 점검 안내',
                body: '오늘 자정부터 점검이 진행됩니다.',
                severity: 'WARN',
                starts_at: new Date().toISOString(),
                ends_at: null,
              },
            ],
          };
          return jsonResponse(lastNoticesBody, 200);
        }
        return jsonResponse({ error: 'METHOD_NOT_ALLOWED' }, 405);
      }

      return jsonResponse({ error: 'NOT_FOUND' }, 404);
    });

    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('should submit support ticket via /api/v2/operations/support and load system notices from /api/v2/operations/notices', async () => {
    // 1. 고객지원 화면 렌더링 및 티켓 접수
    const { unmount } = render(<SupportContent />);

    // 1:1 문의 접수 모달 오픈
    const openBtn = screen.getByRole('button', { name: /1:1 문의 접수/ });
    fireEvent.click(openBtn);

    // 제목/내용 입력
    const titleInput = screen.getByPlaceholderText('문의 제목을 입력하세요');
    const contentInput = screen.getByPlaceholderText('문의하실 내용을 상세히 적어주시면 더 빠르고 정확한 답변이 가능합니다.');
    fireEvent.change(titleInput, { target: { value: '긴급 결제 오류 문의' } });
    fireEvent.change(contentInput, { target: { value: '결제 진행 중 오류가 발생했습니다.' } });

    // 제출
    const submitBtn = screen.getByRole('button', { name: /문의 접수하기/ });
    fireEvent.click(submitBtn);

    // 단언 1 & 2: POST /api/v2/operations/support 와 Idempotency-Key
    await waitFor(() => {
      expect(lastTicketPostStatus).toBe(201);
      expect(lastTicketPostHeaders['Idempotency-Key'] || lastTicketPostHeaders['idempotency-key']).toBeDefined();
    });

    unmount();

    // 2. 시스템 공지 화면 렌더링
    render(<SystemNoticesContent />);

    // 단언 3 & 4: GET /api/v2/operations/notices 와 notices 배열
    await waitFor(() => {
      expect(lastNoticesGetStatus).toBe(200);
      expect(Array.isArray(lastNoticesBody?.notices)).toBe(true);
      expect(screen.getByText('시스템 정기 점검 안내')).toBeDefined();
    });
  });
});
