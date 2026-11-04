import {
  RiskAssessmentItem,
  SafetyInspectionItem,
  IncidentEhsItem,
  EhsReviewItem,
  EhsSummary,
} from './types';
import {
  findEarliestReassessmentMonth,
  checkReviewHalfYearStatus,
  isDateOverdue,
} from './deadlines';

export function calculateEhsSummary(
  data: {
    risks: RiskAssessmentItem[];
    inspections: SafetyInspectionItem[];
    incidents: IncidentEhsItem[];
    reviews: EhsReviewItem[];
  },
  now: Date = new Date()
): EhsSummary {
  const { risks, inspections, incidents, reviews } = data;

  const totalRiskAssessments = risks.length;

  const pendingCountermeasures = risks.filter(
    (r) => r.countermeasure_status !== 'COMPLETED'
  ).length;

  const nextReassessmentMonth = findEarliestReassessmentMonth(risks);

  const reviewStatus = checkReviewHalfYearStatus(reviews, undefined, now);
  const halfYearReviewStatus = reviewStatus.label;

  const overdueInspectionsCount = inspections.filter(
    (i) => i.status === 'SCHEDULED' && isDateOverdue(i.inspection_date, now)
  ).length;

  const openIncidentsCount = incidents.filter(
    (inc) => inc.status !== 'CLOSED' && inc.status !== 'RESOLVED'
  ).length;

  const wireframeText = `위험성 평가 ${totalRiskAssessments}건 · 대책 미완료 ${pendingCountermeasures} · 다음 재평가 ${nextReassessmentMonth} · 반기 점검 ${halfYearReviewStatus}`;

  return {
    totalRiskAssessments,
    pendingCountermeasures,
    nextReassessmentMonth,
    halfYearReviewStatus,
    overdueInspectionsCount,
    openIncidentsCount,
    wireframeText,
  };
}
