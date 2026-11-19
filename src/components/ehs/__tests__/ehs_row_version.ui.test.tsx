// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (k: string) => k, lang: 'KO', language: 'ko' }) }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: { uid: 'u1', role: 'admin', company_code: 'COMP_01' }, currentViewBranchId: null }),
}));
vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-portal="true">{children}</div>,
}));
vi.mock('@/lib/v2/client', () => ({ v2Mutate: vi.fn(async () => ({})) }));

import { v2Mutate } from '@/lib/v2/client';
import EhsModals from '../EhsModals';

const closed = {
  riskModalOpen: false, onCloseRisk: () => {}, selectedRisk: null,
  inspectionModalOpen: false, onCloseInspection: () => {}, selectedInspection: null,
  incidentModalOpen: false, onCloseIncident: () => {}, selectedIncident: null,
  reviewModalOpen: false, onCloseReview: () => {}, selectedReview: null,
};

const firstCall = () => {
  const [url, init] = vi.mocked(v2Mutate).mock.calls[0] as unknown as [string, { method: string; body: string }];
  return { url, method: init.method, body: JSON.parse(init.body) };
};

const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });

afterEach(() => {
  cleanup();
  vi.mocked(v2Mutate).mockClear();
});

describe('PGR127 EHS 수정·서명', () => {
  it('위험성평가 수정은 row_version 을 싣고 페이지 콜백을 한 번만 부른다', async () => {
    const onSaveRisk = vi.fn().mockResolvedValue(undefined);
    render(
      <EhsModals
        {...(closed as any)}
        riskModalOpen
        onSaveRisk={onSaveRisk}
        selectedRisk={{ id: 'rsk-1', risk_no: 'RSK-001', workplace: '제1도장공장', risk_factor: '유기용제 증기', severity: 3, probability: 2, countermeasure: '', countermeasure_status: 'PENDING', action_due_date: '2026-12-01', reassessment_date: '2026-12-15', row_version: '2' } as any}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(onSaveRisk).toHaveBeenCalled());
    await settle();
    expect(onSaveRisk).toHaveBeenCalledTimes(1);
    expect(v2Mutate).toHaveBeenCalledTimes(1);
    expect(firstCall()).toEqual({ url: '/api/v2/r/ehs-risks/rsk-1', method: 'PATCH', body: { hazard: '유기용제 증기', likelihood: 2, impact: 3, row_version: '2' } });
  });

  it('사고 수정은 row_version 을 싣고 페이지 콜백을 한 번만 부른다', async () => {
    const onSaveIncident = vi.fn().mockResolvedValue(undefined);
    render(
      <EhsModals
        {...(closed as any)}
        incidentModalOpen
        onSaveIncident={onSaveIncident}
        selectedIncident={{ id: 'inc-1', incident_no: 'INC-001', title: '사다리 미끄러짐', incident_date: '2026-11-10T10:00', incident_type: 'NEAR_MISS', location: '원자재 창고', description: '발판 미끄러짐', immediate_action: '', root_cause: '', recurrence_prevention: '', status: 'REPORTED', row_version: '3' } as any}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(onSaveIncident).toHaveBeenCalled());
    await settle();
    expect(onSaveIncident).toHaveBeenCalledTimes(1);
    expect(v2Mutate).toHaveBeenCalledTimes(1);
    expect(firstCall()).toEqual({
      url: '/api/v2/r/ehs-incidents/inc-1',
      method: 'PATCH',
      body: { equipment_id: null, occurred_at: new Date('2026-11-10T10:00').toISOString(), severity: 'NEAR_MISS', description: '사다리 미끄러짐: 발판 미끄러짐', row_version: '3' },
    });
  });

  it('점검 수정은 row_version 을 싣고 페이지 콜백을 한 번만 부른다', async () => {
    const onSaveInspection = vi.fn().mockResolvedValue(undefined);
    render(
      <EhsModals
        {...(closed as any)}
        inspectionModalOpen
        onSaveInspection={onSaveInspection}
        selectedInspection={{ id: 'insp-1', inspection_no: 'INSP-001', title: '11월 월간 안전점검', inspection_date: '2026-11-10', inspection_type: 'REGULAR', target_area: '가공라인 1-3', result: 'PASS', action_required_note: '', checklist: [], row_version: '4' } as any}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(onSaveInspection).toHaveBeenCalled());
    await settle();
    expect(onSaveInspection).toHaveBeenCalledTimes(1);
    expect(v2Mutate).toHaveBeenCalledTimes(1);
    const call = firstCall();
    expect(call.url).toBe('/api/v2/r/ehs-inspections/insp-1');
    expect(call.method).toBe('PATCH');
    expect(call.body.row_version).toBe('4');
    expect(Object.keys(call.body).sort()).toEqual(['equipment_id', 'inspected_on', 'result', 'row_version']);
  });

  it('반기 점검 서명은 row_version 을 싣는다', async () => {
    const onSignReview = vi.fn().mockResolvedValue(undefined);
    render(
      <EhsModals
        {...(closed as any)}
        reviewModalOpen
        onSignReview={onSignReview}
        isExecutive
        selectedReview={{ id: 'rev-001', company_code: 'COMP_01', branch_uid: 'b1', target_period: '2026 상반기', review_date: '2026-06-30', reviewer_id: 'u1', reviewer_name: '대표', reviewer_rank: '대표이사', summary: '상반기 완료', checklist: [], status: 'SUBMITTED', created_at: '', updated_at: '', row_version: '5' } as any}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: '경영책임자 최종 서명 완료' }));
    await waitFor(() => expect(onSignReview).toHaveBeenCalledTimes(1));
    expect(v2Mutate).toHaveBeenCalledTimes(1);
    const call = firstCall();
    expect(call.url).toBe('/api/v2/r/ehs-reviews/rev-001');
    expect(call.method).toBe('PATCH');
    expect(call.body.row_version).toBe('5');
    expect(Object.keys(call.body).sort()).toEqual(['conclusion', 'reviewed_at', 'row_version']);
  });
});
