import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import EhsSummaryBanner from './EhsSummaryBanner';
import EhsNavTabs from './EhsNavTabs';
import RiskAssessmentTab from './RiskAssessmentTab';
import SafetyInspectionTab from './SafetyInspectionTab';
import IncidentTab from './IncidentTab';
import EhsReviewTab from './EhsReviewTab';
import EducationLinkTab from './EducationLinkTab';
import type {
  RiskAssessmentItem,
  SafetyInspectionItem,
  IncidentEhsItem,
  EhsReviewItem,
} from '@/lib/ehs/types';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => children,
}));

describe('EHS Components Render Tests', () => {
  it('renders EhsSummaryBanner with exact wireframe content', () => {
    const summary = {
      totalRiskAssessments: 12,
      pendingCountermeasures: 2,
      nextReassessmentMonth: '2027-01',
      halfYearReviewStatus: '2026 하반기 미완료',
      overdueInspectionsCount: 0,
      openIncidentsCount: 0,
      wireframeText: '위험성 평가 12건 · 대책 미완료 2 · 다음 재평가 2027-01 · 반기 점검 2026 하반기 미완료',
    };

    const html = renderToStaticMarkup(React.createElement(EhsSummaryBanner, { summary }));
    expect(html).toContain('위험성 평가');
    expect(html).toContain('12');
    expect(html).toContain('대책 미완료');
    expect(html).toContain('2');
    expect(html).toContain('다음 재평가');
    expect(html).toContain('2027-01');
    expect(html).toContain('반기 점검');
    expect(html).toContain('2026 하반기 미완료');
  });

  it('renders EhsNavTabs', () => {
    const html = renderToStaticMarkup(
      React.createElement(EhsNavTabs, { activeTab: 'risks', onTabChange: () => {} })
    );
    expect(html).toContain('위험성 평가');
    expect(html).toContain('안전점검');
    expect(html).toContain('아차사고·사고 보고');
    expect(html).toContain('반기 경영책임자 점검');
    expect(html).toContain('안전교육 이력');
  });

  it('renders RiskAssessmentTab with items', () => {
    const mockRisk: RiskAssessmentItem = {
      id: 'RA-1',
      company_code: 'COMP-1',
      branch_uid: 'HQ',
      workplace: '프레스라인',
      risk_factor: '손 끼임 위험',
      severity: 4,
      probability: 3,
      risk_level: 12,
      countermeasure: '광전자식 안전센서 설치',
      countermeasure_status: 'PENDING',
      action_due_date: '2026-12-31',
      reassessment_date: '2027-01-15',
      status: 'ASSESSED',
      assessor_id: 'u1',
      assessor_name: '안전관리자',
      created_at: '2026-11-01',
      updated_at: '2026-11-01',
    };

    const html = renderToStaticMarkup(
      React.createElement(RiskAssessmentTab, {
        items: [mockRisk],
        onOpenCreate: () => {},
        onEdit: () => {},
      })
    );
    expect(html).toContain('프레스라인');
    expect(html).toContain('손 끼임 위험');
    expect(html).toContain('중위험');
    expect(html).toContain('미완료');
  });

  it('renders SafetyInspectionTab with items', () => {
    const mockInsp: SafetyInspectionItem = {
      id: 'INSP-1',
      company_code: 'COMP-1',
      branch_uid: 'HQ',
      title: '11월 정기 안전점검',
      inspection_date: '2026-11-04',
      inspection_type: 'REGULAR',
      target_area: '제1가공공장',
      inspector_id: 'u1',
      inspector_name: '홍길동',
      checklist: [{ id: '1', item: '소화기 비치', pass: true }],
      result: 'PASS',
      status: 'COMPLETED',
      created_at: '2026-11-04',
      updated_at: '2026-11-04',
    };

    const html = renderToStaticMarkup(
      React.createElement(SafetyInspectionTab, {
        items: [mockInsp],
        onOpenCreate: () => {},
        onEdit: () => {},
      })
    );
    expect(html).toContain('11월 정기 안전점검');
    expect(html).toContain('제1가공공장');
    expect(html).toContain('양호');
  });

  it('renders IncidentTab with items', () => {
    const mockIncident: IncidentEhsItem = {
      id: 'INC-1',
      company_code: 'COMP-1',
      branch_uid: 'HQ',
      title: '적재물 전도 아차사고',
      incident_date: '2026-11-03',
      incident_type: 'NEAR_MISS',
      location: '자재창고 A동',
      description: '파렛트 적재물 흔들림',
      immediate_action: '작업 중지 및 재적재',
      reporter_id: 'u1',
      reporter_name: '이순신',
      status: 'REPORTED',
      created_at: '2026-11-03',
      updated_at: '2026-11-03',
    };

    const html = renderToStaticMarkup(
      React.createElement(IncidentTab, {
        items: [mockIncident],
        onOpenCreate: () => {},
        onEdit: () => {},
      })
    );
    expect(html).toContain('적재물 전도 아차사고');
    expect(html).toContain('아차사고');
    expect(html).toContain('자재창고 A동');
  });

  it('renders EhsReviewTab with items and budget in won', () => {
    const mockReview: EhsReviewItem = {
      id: 'REV-1',
      company_code: 'COMP-1',
      branch_uid: 'HQ',
      target_period: '2026 하반기',
      review_date: '2026-11-04',
      reviewer_id: 'u1',
      reviewer_name: '김대표',
      reviewer_rank: '대표이사',
      summary: '하반기 안전관리체계 정상 가동 확인',
      checklist: [],
      budget_executed_amount: 15000000,
      status: 'SIGNED',
      signature: {
        signed_at: '2026-11-04',
        signed_by: '김대표',
        statement: '확인 완료',
      },
      created_at: '2026-11-04',
      updated_at: '2026-11-04',
    };

    const html = renderToStaticMarkup(
      React.createElement(EhsReviewTab, {
        items: [mockReview],
        onOpenCreate: () => {},
        onSelectReview: () => {},
      })
    );
    expect(html).toContain('2026 하반기');
    expect(html).toContain('15,000,000 원');
    expect(html).toContain('서명완료');
  });

  it('renders EducationLinkTab with link to hr/education', () => {
    const html = renderToStaticMarkup(React.createElement(EducationLinkTab));
    expect(html).toContain('산업안전보건 교육 이력');
    expect(html).toContain('/hr/education');
  });
});
