// @vitest-environment jsdom
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import EhsModals from '../EhsModals';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'KO', language: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: 'u1', role: 'admin', company_code: 'COMP_01' },
    currentViewBranchId: null,
  }),
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-portal="true">{children}</div>,
}));

describe('EHS Modals (v2)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => { cleanup(); restoreAuth(); vi.unstubAllGlobals(); });

  it('should submit risk assessment and incident reports via v2 mutation', async () => {
    let saveIncidentRes: any;
    let saveInspectionRes: any;

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();
      const headers = new Headers(init?.headers);

      if (url.includes('/api/v2/me')) {
        return jsonResponse({ memberships: [{ companyId: 'COMP_01', status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }] });
      }
      if (!headers.get('Authorization') || !headers.get('x-company-id')) {
        return jsonResponse({ error: 'UNAUTHORIZED' }, 401);
      }
      if (url.includes('/api/v2/r/ehs-risks') && method === 'POST') {
        return jsonResponse({ id: 'rsk-1', risk_no: 'RSK-001' }, 201);
      }
      if (url.includes('/api/v2/r/ehs-incidents') && method === 'POST') {
        saveIncidentRes = jsonResponse({ id: 'inc-1', incident_no: 'INC-001' }, 201);
        return saveIncidentRes;
      }
      if (url.includes('/api/v2/r/ehs-inspections') && method === 'POST') {
        saveInspectionRes = jsonResponse({ id: 'insp-1', inspection_no: 'INSP-001' }, 201);
        return saveInspectionRes;
      }
      return jsonResponse({ error: 'NOT_FOUND' }, 404);
    });

    const onSaveRisk = vi.fn().mockResolvedValue(undefined);
    const onSaveIncident = vi.fn().mockResolvedValue(undefined);
    const onSaveInspection = vi.fn().mockResolvedValue(undefined);

    const { rerender } = render(
      <EhsModals
        riskModalOpen={true} onCloseRisk={() => {}} onSaveRisk={onSaveRisk} selectedRisk={null}
        inspectionModalOpen={false} onCloseInspection={() => {}} onSaveInspection={onSaveInspection} selectedInspection={null}
        incidentModalOpen={false} onCloseIncident={() => {}} onSaveIncident={onSaveIncident} selectedIncident={null}
        reviewModalOpen={false} onCloseReview={() => {}} selectedReview={null}
      />
    );

    // 1. Submit Risk Assessment
    fireEvent.change(screen.getByPlaceholderText('작업장 또는 공정명'), { target: { value: '제1도장공장' } });
    fireEvent.change(screen.getByPlaceholderText('구체적 유해·위험요인'), { target: { value: '유기용제 증기 흡입 위험' } });
    const riskDates = document.querySelectorAll('input[type="date"]');
    if (riskDates[0]) fireEvent.change(riskDates[0], { target: { value: '2026-12-01' } });
    if (riskDates[1]) fireEvent.change(riskDates[1], { target: { value: '2026-12-15' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => {
      expect(onSaveRisk).toHaveBeenCalledWith(expect.objectContaining({ risk_no: expect.any(String) }));
    });

    // 2. Submit Incident
    rerender(
      <EhsModals
        riskModalOpen={false} onCloseRisk={() => {}} onSaveRisk={onSaveRisk} selectedRisk={null}
        inspectionModalOpen={false} onCloseInspection={() => {}} onSaveInspection={onSaveInspection} selectedInspection={null}
        incidentModalOpen={true} onCloseIncident={() => {}} onSaveIncident={onSaveIncident} selectedIncident={null}
        reviewModalOpen={false} onCloseReview={() => {}} selectedReview={null}
      />
    );
    fireEvent.change(screen.getByPlaceholderText('사고 요약 제목'), { target: { value: '사다리 미끄러짐' } });
    const incidentDateTime = document.querySelector('input[type="datetime-local"]');
    if (incidentDateTime) fireEvent.change(incidentDateTime, { target: { value: '2026-11-10T10:00' } });
    fireEvent.change(screen.getByPlaceholderText('구체적 발생 위치'), { target: { value: '원자재 창고 2번 선반' } });
    fireEvent.change(screen.getByPlaceholderText('사고 발생 경위 및 상황'), { target: { value: '사다리 발판 미끄러짐' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => { expect(saveIncidentRes?.status).toBe(201); });
    expect(saveIncidentRes.status).toBe(201);

    // 3. Submit Inspection
    rerender(
      <EhsModals
        riskModalOpen={false} onCloseRisk={() => {}} onSaveRisk={onSaveRisk} selectedRisk={null}
        inspectionModalOpen={true} onCloseInspection={() => {}} onSaveInspection={onSaveInspection} selectedInspection={null}
        incidentModalOpen={false} onCloseIncident={() => {}} onSaveIncident={onSaveIncident} selectedIncident={null}
        reviewModalOpen={false} onCloseReview={() => {}} selectedReview={null}
      />
    );
    fireEvent.change(screen.getByPlaceholderText('정기 안전점검'), { target: { value: '11월 월간 안전점검' } });
    const inspectionDate = document.querySelector('input[type="date"]');
    if (inspectionDate) fireEvent.change(inspectionDate, { target: { value: '2026-11-10' } });
    fireEvent.change(screen.getByPlaceholderText('1공장 생산라인 전체'), { target: { value: '가공라인 1-3' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => { expect(saveInspectionRes?.status).toBe(201); });
    expect(saveInspectionRes.status).toBe(201);
  });

  it('should submit and sign review via v2 mutation', async () => {
    let reviewPosted = false;
    let reviewSigned = false;

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();
      const headers = new Headers(init?.headers);

      if (url.includes('/api/v2/me')) {
        return jsonResponse({ memberships: [{ companyId: 'COMP_01', status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }] });
      }
      if (!headers.get('Authorization') || !headers.get('x-company-id')) {
        return jsonResponse({ error: 'UNAUTHORIZED' }, 401);
      }
      if (url.includes('/api/v2/r/ehs-reviews') && method === 'POST') {
        reviewPosted = true;
        return jsonResponse({ id: 'rev-new', source_type: 'EHS_SEMI_ANNUAL' }, 201);
      }
      if (url.includes('/api/v2/r/ehs-reviews/rev-001') && method === 'PATCH') {
        reviewSigned = true;
        return jsonResponse({ id: 'rev-001', conclusion: 'OK' }, 200);
      }
      return jsonResponse({ error: 'NOT_FOUND' }, 404);
    });

    const onSaveReview = vi.fn().mockResolvedValue(undefined);
    const onSignReview = vi.fn().mockResolvedValue(undefined);

    const { rerender } = render(
      <EhsModals
        riskModalOpen={false} onCloseRisk={() => {}} selectedRisk={null}
        inspectionModalOpen={false} onCloseInspection={() => {}} selectedInspection={null}
        incidentModalOpen={false} onCloseIncident={() => {}} selectedIncident={null}
        reviewModalOpen={true} onCloseReview={() => {}} onSaveReview={onSaveReview}
        onSignReview={onSignReview} selectedReview={null} isExecutive={true}
      />
    );

    fireEvent.change(screen.getByPlaceholderText('2026 하반기'), { target: { value: '2026 상반기' } });
    const reviewDateInput = document.querySelector('input[type="date"]');
    if (reviewDateInput) fireEvent.change(reviewDateInput, { target: { value: '2026-06-30' } });
    fireEvent.change(screen.getByPlaceholderText('중대재해처벌법 제4조 이행 점검 내용'), { target: { value: '상반기 점검 완료' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(reviewPosted).toBe(true);
      expect(onSaveReview).toHaveBeenCalledWith(expect.objectContaining({ target_period: '2026 상반기' }));
    });

    rerender(
      <EhsModals
        riskModalOpen={false} onCloseRisk={() => {}} selectedRisk={null}
        inspectionModalOpen={false} onCloseInspection={() => {}} selectedInspection={null}
        incidentModalOpen={false} onCloseIncident={() => {}} selectedIncident={null}
        reviewModalOpen={true} onCloseReview={() => {}} onSaveReview={onSaveReview}
        onSignReview={onSignReview}
        selectedReview={{ id: 'rev-001', company_code: 'COMP_01', branch_uid: 'b1', target_period: '2026 상반기', review_date: '2026-06-30', reviewer_id: 'u1', reviewer_name: '대표', reviewer_rank: '대표이사', summary: '상반기 완료', checklist: [], status: 'SUBMITTED', created_at: '', updated_at: '' }}
        isExecutive={true}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: '경영책임자 최종 서명 완료' }));
    await waitFor(() => {
      expect(reviewSigned).toBe(true);
      expect(onSignReview).toHaveBeenCalledWith('rev-001', expect.objectContaining({ statement: expect.any(String) }));
    });
  });
});
