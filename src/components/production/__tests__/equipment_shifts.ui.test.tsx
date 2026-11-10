// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import * as realtimeModule from '@/lib/v2/realtime';
import EquipmentContent from '@/app/[lang]/production/equipment/components/EquipmentContent';
import ShiftsContent from '@/app/[lang]/production/shifts/components/ShiftsContent';

const COMPANY_ID = '11111111-1111-4111-8111-111111111111';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'ko' }),
}));
vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-portal="true">{children}</div>,
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: '22222222-2222-4222-8222-222222222222', role: 'admin', company_code: COMPANY_ID },
    currentViewBranchId: null,
  }),
}));

const mockMe = {
  memberships: [{
    companyId: COMPANY_ID,
    memberId: '22222222-2222-4222-8222-222222222222',
    status: 'ACTIVE',
    validFrom: '2020-01-01',
    validTo: null,
  }],
};
const mockEquipment = [{
  id: '33333333-3333-4333-8333-333333333333',
  code: 'EQ-01',
  name: 'CNC 머시닝 1호기',
  equipment_type: 'MACHINING',
  status: 'ACTIVE',
}];
const mockEmployees = [{
  id: '44444444-4444-4444-8444-444444444444',
  employee_no: 'EMP-001',
  name: '홍길동',
  status: 'ACTIVE',
}];
const mockPatterns = [{
  id: '55555555-5555-4555-8555-555555555555',
  code: 'DAY',
  name: '주간조',
}];

describe('Equipment & Shifts UI (v2)', () => {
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

  it('renders equipment content and opens micro-stop downtime recording modal', async () => {
    let capturedDowntimeCompany = '';
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      if (url.includes('/api/v2/me')) return jsonResponse(mockMe);
      if (url.includes('/api/v2/r/equipment')) return jsonResponse({ rows: mockEquipment, limit: 200, offset: 0 });
      if (url.includes('/api/v2/r/toolings')) return jsonResponse({ rows: [], limit: 200, offset: 0 });
      if (url.includes('/api/v2/r/maintenance-plans')) return jsonResponse({ rows: [], limit: 200, offset: 0 });
      if (url.includes('/api/v2/r/downtime-events') && init?.method === 'POST') {
        capturedDowntimeCompany = headers.get('x-company-id') || '';
        return jsonResponse({ id: '66666666-6666-4666-8666-666666666666', row_version: 1 }, 201);
      }
      return jsonResponse({ rows: [], limit: 200, offset: 0 });
    });

    render(<EquipmentContent />);

    await waitFor(() => {
      expect(screen.getByText('CNC 머시닝 1호기')).toBeDefined();
    });

    const stopButton = screen.getByText('정지 기록');
    fireEvent.click(stopButton);

    await waitFor(() => {
      expect(screen.getByText('설비 미세 정지(Micro-stop) 기록')).toBeDefined();
    });

    const saveButton = screen.getByText('정지 기록 저장');
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(capturedDowntimeCompany).toBe(COMPANY_ID);
    });
  });

  it('renders shifts schedule with v2 employees and submits shift assignment with x-company-id', async () => {
    let capturedMethod = '';
    let capturedCompanyHeader = '';

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      if (url.includes('/api/v2/me')) return jsonResponse(mockMe);
      if (headers.get('x-company-id') !== COMPANY_ID) {
        return new Response(JSON.stringify({ error: 'COMPANY_ID_MISMATCH' }), { status: 403 });
      }
      if (url.includes('/api/v2/r/employees')) return jsonResponse({ rows: mockEmployees, limit: 200, offset: 0 });
      if (url.includes('/api/v2/r/shift-patterns')) return jsonResponse({ rows: mockPatterns, limit: 50, offset: 0 });
      if (url.includes('/api/v2/r/shift-assignments')) {
        if (init?.method === 'POST') {
          capturedMethod = init.method;
          capturedCompanyHeader = headers.get('x-company-id') || '';
          return jsonResponse({ id: '77777777-7777-4777-8777-777777777777', row_version: 1 }, 201);
        }
        return jsonResponse({ rows: [], limit: 500, offset: 0 });
      }
      return jsonResponse({ rows: [], limit: 200, offset: 0 });
    });

    render(<ShiftsContent />);

    await waitFor(() => {
      expect(screen.getByText('홍길동')).toBeDefined();
    });

    const cellButton = screen.getAllByRole('button', { name: '주간' })[0];
    fireEvent.click(cellButton);

    const saveButton = screen.getByText('스케줄 저장 & 급여 연동');
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(capturedMethod).toBe('POST');
      expect(capturedCompanyHeader).toBe(COMPANY_ID);
    });
  });
});
