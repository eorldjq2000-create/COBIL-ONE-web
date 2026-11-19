// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ApprovalFormManage from '@/components/approval/ApprovalFormManage';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'ko' }),
}));

vi.mock('@/lib/firebase', () => ({
  db: {},
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  onSnapshot: vi.fn((_q, _cb) => () => {}),
  query: vi.fn(),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: 'u-admin-1', role: 'admin', company_code: 'COMP-TEST' },
    currentViewBranchId: null,
  }),
}));

vi.mock('@/components/common/confirm/useConfirm', () => ({
  useConfirm: () => vi.fn().mockResolvedValue(true),
}));

describe('ApprovalFormManage (v2)', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const options = init || {};
      const headers = new Headers(options.headers);
      const method = (options.method || 'GET').toUpperCase();
      const companyId = headers.get('x-company-id');

      if (companyId !== 'COMP-TEST') {
        return new Response(JSON.stringify({ error: 'COMPANY_HEADER_REQUIRED' }), { status: 400 });
      }

      if (url === '/api/v2/r/approval-definitions') {
        if (method === 'GET') {
          return new Response(
            JSON.stringify({
              rows: [
                {
                  id: 'def-custom-1',
                  code: 'PROJ_EXPENSE',
                  version_no: 1,
                  document_type: '지출결의서',
                  status: 'DRAFT',
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (method === 'POST') {
          return new Response(
            JSON.stringify({
              id: 'def-custom-2',
              code: 'PROJ_EXPENSE',
              version_no: 2,
              document_type: '지출결의서',
              status: 'DRAFT',
            }),
            { status: 201 }
          );
        }
      }

      if (url.startsWith('/api/v2/r/approval-definitions/') && url.endsWith('/cancel') && method === 'POST') {
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }

      if (url === '/api/v2/r/approval-definition-steps' && method === 'POST') {
        return new Response(JSON.stringify({ success: true }), { status: 201 });
      }

      return new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 400 });
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('should fetch approval definitions from v2 r/approval-definitions', async () => {
    render(<ApprovalFormManage />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v2/r/approval-definitions',
        expect.anything()
      );
    });

    // 새 양식 만들기 모달 열기 및 등록 시 v2 POST 검증
    const createBtn = screen.getByText('새 양식 만들기');
    fireEvent.click(createBtn);

    const titleInput = screen.getByPlaceholderText('예: 프로젝트 지출 품의서');
    fireEvent.change(titleInput, { target: { value: '프로젝트 지출 품의서' } });

    const submitBtn = screen.getByText('양식 저장');
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v2/r/approval-definitions',
        expect.objectContaining({ method: 'POST' })
      );
    });
  });

  it('should handle cancel/delete form via v2 cancel endpoint', async () => {
    render(<ApprovalFormManage />);

    await waitFor(() => {
      expect(screen.getByText('PROJ_EXPENSE')).toBeDefined();
    });

    const deleteBtn = screen.getByTitle('양식 삭제');
    fireEvent.click(deleteBtn);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v2/r/approval-definitions/def-custom-1/cancel',
        expect.objectContaining({ method: 'POST' })
      );
      const cancelCall = fetchMock.mock.calls.find(([url]) => String(url).includes('/approval-definitions/def-custom-1/cancel'));
      expect(JSON.parse(String(cancelCall![1]?.body))).toEqual({ reason: '결재 양식 삭제' });
    });
  });

  it('should update approval line by creating new version in v2', async () => {
    render(<ApprovalFormManage />);

    await waitFor(() => {
      expect(screen.getByText('PROJ_EXPENSE')).toBeDefined();
    });

    const editLineBtn = screen.getByText('결재선 편집');
    fireEvent.click(editLineBtn);

    const lineInput = screen.getByPlaceholderText('예: 과장 -> 부장 -> 대표');
    fireEvent.change(lineInput, { target: { value: '팀장 -> 본부장 -> 대표' } });

    const saveLineBtn = screen.getByText('결재선 업데이트');
    fireEvent.click(saveLineBtn);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v2/r/approval-definitions',
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('"version_no":2'),
        })
      );
    });
  });
});
