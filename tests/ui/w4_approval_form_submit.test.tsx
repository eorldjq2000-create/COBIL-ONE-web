// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, renderHook, act, waitFor } from '@testing-library/react';
import ApprovalFormModal from '@/components/approval/ApprovalFormModal';
import { useApprovalFormData } from '@/components/approval/approval-form/useApprovalFormData';
import { createApprovalDocAction } from '@/hooks/approval-dashboard/approvalActions';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (str: string) => str,
    formatCurrency: (val: number) => `${val.toLocaleString()} 원`,
  }),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  },
}));

describe('W4 Approval Form Submit Tests', () => {
  const mockUser = {
    uid: 'user_123',
    company_code: 'COMP_001',
    user_name: '홍길동',
    branch: '본사',
    role: 'member',
    rank: '대리',
  };

  let fetchMock: any;

  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock = vi.fn(async (url: string, options: any) => {
      const headers = options?.headers || {};
      const companyId = headers['x-company-id'] ||
        (headers instanceof Headers ? headers.get('x-company-id') : null) ||
        (typeof headers.get === 'function' ? headers.get('x-company-id') : null);

      if (url === '/api/v2/r/employees' && (options?.method === 'GET' || !options?.method) && companyId === 'COMP_001') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            rows: [
              { id: 'emp_1', name: '김부장', rank: '부장', branch: '본사', role: 'member' },
              { id: 'emp_2', name: '이과장', rank: '과장', branch: '본사', role: 'member' }
            ]
          }),
        };
      }

      if (url === '/api/v2/engines/approval/submit' && options?.method === 'POST' && companyId === 'COMP_001') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: '550e8400-e29b-41d4-a716-446655440000',
            status: 'IN_PROGRESS',
          }),
        };
      }

      return {
        ok: false,
        status: 400,
        json: async () => ({ error: 'INVALID_REQUEST' }),
      };
    });

    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('should submit approval draft via v2 submit endpoint', async () => {
    const { result } = renderHook(() => useApprovalFormData(true, mockUser));
    await waitFor(() => {
      expect(result.current.availableStaff.length).toBeGreaterThan(0);
    });

    const useApprovalFormDataResult = result.current;
    expect(useApprovalFormDataResult.availableStaff[0]).toHaveProperty('id');

    render(
      <ApprovalFormModal
        isOpen={true}
        onClose={vi.fn()}
        onSubmit={async (data, line) => {
          await createApprovalDocAction(data, line, mockUser as any);
        }}
        appUser={mockUser}
      />
    );

    expect(screen.queryByText('Firestore')).toBeNull();

    await waitFor(() => {
      expect(screen.getByText(/김부장/)).toBeDefined();
    });

    const titleInput = screen.getByLabelText(/기안 제목/i);
    fireEvent.change(titleInput, { target: { value: '2026 하반기 사업 기안' } });

    const form = screen.getByRole('form', { name: /approval-form/i });
    await act(async () => {
      fireEvent.submit(form);
    });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v2/engines/approval/submit',
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('"document_type"'),
        })
      );
    });
  });
});
