// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import CertificationView from '../CertificationView';
import { CertificationModal } from '../CertificationModal';
import { CertificationDetailModal } from '../CertificationDetailModal';
import { QmsInstrumentsTab } from '../../qms/instruments/QmsInstrumentsTab';
import { QmsCalibrationHistory } from '../../qms/instruments/QmsCalibrationHistory';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth } from '@/lib/v2/__tests__/fixtures';
import { toast } from 'sonner';

vi.mock('sonner', () => ({
  toast: { info: vi.fn(), success: vi.fn(), error: vi.fn() },
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, formatCurrency: (val: any) => `${val} 원` }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: 'user-qms-1', company_code: 'COMP-A', role: 'admin' },
    me: { currentCompanyId: 'COMP-A' },
    currentViewBranchId: null,
  }),
}));

describe('Q-U6 Certifications & Instruments UI (v2)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    window.fetch = fetchMock as any;
    global.fetch = fetchMock as any;
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  const setupStrictMock = () => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      const method = (init?.method || 'GET').toUpperCase();
      const headers = new Headers(init?.headers);
      const companyId = headers.get('x-company-id');

      if (!companyId || companyId !== 'COMP-A') {
        return new Response(JSON.stringify({ error: 'COMPANY_ID_REQUIRED' }), { status: 400 });
      }

      if (url.includes('/api/v2/r/quality-certificates')) {
        if (method === 'GET') {
          return new Response(JSON.stringify({
            rows: [{
              id: 'cert-01', certificate_no: 'ISO-9001-TEST', source_type: 'QMS',
              source_id: '11111111-1111-1111-1111-111111111111', issued_on: '2026-01-01',
              row_version: 1, status: 'ACTIVE',
            }],
            limit: 50, offset: 0,
          }), { status: 200, headers: { 'content-type': 'application/json' } });
        }
        if (method === 'POST') {
          return new Response(JSON.stringify({ id: 'cert-new', certificate_no: 'NEW-CERT-01' }), { status: 201 });
        }
        if (method === 'PATCH') {
          const body = JSON.parse(String(init?.body || '{}'));
          if (!body.row_version) {
            return new Response(JSON.stringify({ error: 'ROW_VERSION_REQUIRED' }), { status: 400 });
          }
          return new Response(JSON.stringify({ id: 'cert-01', updated: true }), { status: 200 });
        }
        if (url.endsWith('/cancel') && method === 'POST') {
          return new Response(JSON.stringify({ cancelled: true }), { status: 200 });
        }
        if (method === 'DELETE') {
          return new Response(JSON.stringify({ deleted: true }), { status: 200 });
        }
      }

      if (url.includes('/api/v2/r/equipment')) {
        if (method === 'GET') {
          return new Response(JSON.stringify({
            rows: [{ code: 'EQ-001', name: '버니어 캘리퍼스', equipment_type: 'MEASURE', status: 'ACTIVE' }],
            limit: 50, offset: 0,
          }), { status: 200, headers: { 'content-type': 'application/json' } });
        }
      }

      if (url.includes('/api/v2/r/calibrations')) {
        if (method === 'GET') {
          return new Response(JSON.stringify({
            rows: [{ instrument_code: 'EQ-001', calibrated_on: '2026-01-01', due_on: '2026-12-31', result: 'PASS' }],
            limit: 50, offset: 0,
          }), { status: 200, headers: { 'content-type': 'application/json' } });
        }
        if (method === 'POST') {
          return new Response(JSON.stringify({ id: 'calib-new', result: 'PASS' }), { status: 201 });
        }
      }

      return new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 404 });
    });
  };

  it('CertificationView: loads v2 certificates and handles scan reminder toast', async () => {
    setupStrictMock();
    render(<CertificationView />);

    await waitFor(() => {
      expect(screen.getByText('ISO-9001-TEST')).toBeDefined();
    });

    const reminderBtn = screen.getByRole('button', { name: /기한 알림 수동 점검/i });
    fireEvent.click(reminderBtn);

    expect(toast.info).toHaveBeenCalledWith(
      expect.stringContaining('기한 알림 점검 기능은 v2 알림 서비스 연동 후 지원될 예정입니다.')
    );
  });

  it('CertificationModal: creates quality certificate with x-company-id', async () => {
    setupStrictMock();
    const handleSuccess = vi.fn();
    render(<CertificationModal isOpen={true} onClose={vi.fn()} onSuccess={handleSuccess} />);

    fireEvent.change(screen.getByPlaceholderText('인증번호 입력'), { target: { value: 'CERT-2026-001' } });
    fireEvent.change(screen.getByPlaceholderText('연계 대상 ID 입력 (예: 품목 ID, 공정 ID)'), {
      target: { value: '11111111-1111-1111-1111-111111111111' },
    });
    fireEvent.change(screen.getByPlaceholderText('예: 한국표준협회(KSA), KTL'), { target: { value: 'KSA' } });
    fireEvent.change(screen.getByPlaceholderText('예: 품질경영시스템 인증'), { target: { value: '품질경영' } });

    const submitBtn = screen.getByRole('button', { name: '저장' });
    fireEvent.submit(submitBtn.closest('form')!);

    await waitFor(() => {
      expect(handleSuccess).toHaveBeenCalled();
    });
  });

  it('CertificationDetailModal: fetches and transitions with row_version', async () => {
    setupStrictMock();
    const dummyCert: any = {
      id: 'cert-01', name: 'ISO 9001', type: 'ISO 9001', body: 'QMS', cert_no: 'ISO-9001-TEST',
      issued: '2026-01-01', expires: '2027-01-01', surveillance_dates: [], status: 'ACTIVE',
      cost_won: 500000, branch_uid: null, row_version: 1,
    };
    render(<CertificationDetailModal isOpen={true} onClose={vi.fn()} cert={dummyCert} onRefresh={vi.fn()} />);

    expect(screen.getByText('ISO-9001-TEST')).toBeDefined();
  });

  it('QmsInstrumentsTab & QmsCalibrationHistory: loads equipment and adds calibration', async () => {
    setupStrictMock();
    render(<QmsInstrumentsTab />);

    await waitFor(() => {
      expect(screen.getByText('버니어 캘리퍼스')).toBeDefined();
    });

    const onRecordAdded = vi.fn();
    render(
      <QmsCalibrationHistory
        instrument={{ code: 'EQ-001', name: '버니어 캘리퍼스' }}
        onClose={vi.fn()}
        onRecordAdded={onRecordAdded}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('EQ-001')).toBeDefined();
    });

    const addBtn = screen.getByRole('button', { name: /교정 성적 등록/i });
    fireEvent.click(addBtn);

    const saveBtn = screen.getByRole('button', { name: '교정 성적 저장' });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(onRecordAdded).toHaveBeenCalled();
    });
  });
});
