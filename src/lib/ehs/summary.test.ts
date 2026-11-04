import { describe, it, expect } from 'vitest';
import { calculateEhsSummary } from './summary';
import type { RiskAssessmentItem, SafetyInspectionItem, IncidentEhsItem, EhsReviewItem } from './types';

describe('calculateEhsSummary Pure Function', () => {
  it('matches the wireframe format exactly', () => {
    // WIREFRAME:
    // 위험성 평가 12건 · 대책 미완료 2 · 다음 재평가 2027-01 · 반기 점검 2026 하반기 미완료

    const mockRisks: Partial<RiskAssessmentItem>[] = Array.from({ length: 12 }, (_, i) => ({
      id: `RA-${i}`,
      company_code: 'COMP-1',
      branch_uid: 'HQ',
      workplace: `작업장 ${i}`,
      risk_factor: `위험요인 ${i}`,
      severity: 3,
      probability: 3,
      risk_level: 9,
      countermeasure: '대책',
      countermeasure_status: i < 2 ? 'PENDING' : 'COMPLETED',
      action_due_date: '2026-12-31',
      reassessment_date: i === 0 ? '2027-01-15' : '2027-06-30',
      status: 'ASSESSED',
      assessor_id: 'user1',
      assessor_name: '관리자',
      created_at: '2026-11-01',
      updated_at: '2026-11-01',
    }));

    const mockInspections: Partial<SafetyInspectionItem>[] = [];
    const mockIncidents: Partial<IncidentEhsItem>[] = [];
    const mockReviews: Partial<EhsReviewItem>[] = [
      {
        id: 'REV-1',
        target_period: '2026 하반기',
        status: 'DRAFT',
      },
    ];

    const now = new Date('2026-11-04T09:00:00+09:00');
    const summary = calculateEhsSummary(
      {
        risks: mockRisks as RiskAssessmentItem[],
        inspections: mockInspections as SafetyInspectionItem[],
        incidents: mockIncidents as IncidentEhsItem[],
        reviews: mockReviews as EhsReviewItem[],
      },
      now
    );

    expect(summary.totalRiskAssessments).toBe(12);
    expect(summary.pendingCountermeasures).toBe(2);
    expect(summary.nextReassessmentMonth).toBe('2027-01');
    expect(summary.halfYearReviewStatus).toBe('2026 하반기 미완료');
    expect(summary.wireframeText).toBe(
      '위험성 평가 12건 · 대책 미완료 2 · 다음 재평가 2027-01 · 반기 점검 2026 하반기 미완료'
    );
  });
});
