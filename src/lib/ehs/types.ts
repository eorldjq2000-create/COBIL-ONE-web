export type RiskAssessmentStatus =
  | 'DRAFT'
  | 'ASSESSED'
  | 'ACTION_REQUIRED'
  | 'IMPROVED'
  | 'CLOSED';

export type CountermeasureStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';

export type InspectionStatus =
  | 'SCHEDULED'
  | 'COMPLETED'
  | 'ACTION_PENDING'
  | 'ACTION_RESOLVED';

export type InspectionType = 'REGULAR' | 'SPECIAL' | 'DAILY' | 'SEASONAL';

export type InspectionResult = 'PASS' | 'ACTION_NEEDED' | 'FAIL';

export type IncidentStatus =
  | 'REPORTED'
  | 'INVESTIGATING'
  | 'ACTION_IN_PROGRESS'
  | 'RESOLVED'
  | 'CLOSED';

export type IncidentType = 'NEAR_MISS' | 'MINOR' | 'SERIOUS' | 'FATAL';

export type ReviewStatus = 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'SIGNED';

export interface EhsAttachment {
  name: string;
  url: string;
  uploaded_at?: string;
}

export interface EhsHistoryEntry {
  at: string;
  by: string;
  by_name?: string;
  action: string;
  from_status?: string;
  to_status?: string;
  comment?: string;
}

export interface RiskAssessmentItem {
  id: string;
  company_code: string;
  branch_uid: string;
  workplace: string;
  risk_factor: string;
  severity: number;
  probability: number;
  risk_level: number;
  countermeasure: string;
  countermeasure_status: CountermeasureStatus;
  action_due_date: string;
  reassessment_date: string;
  status: RiskAssessmentStatus;
  assessor_id: string;
  assessor_name: string;
  attachments?: EhsAttachment[];
  history?: EhsHistoryEntry[];
  created_at: string;
  updated_at: string;
}

export interface InspectionChecklistItem {
  id: string;
  item: string;
  pass: boolean;
  note?: string;
}

export interface SafetyInspectionItem {
  id: string;
  company_code: string;
  branch_uid: string;
  title: string;
  inspection_date: string;
  inspection_type: InspectionType;
  target_area: string;
  inspector_id: string;
  inspector_name: string;
  checklist: InspectionChecklistItem[];
  result: InspectionResult;
  action_required_note?: string;
  status: InspectionStatus;
  attachments?: EhsAttachment[];
  history?: EhsHistoryEntry[];
  created_at: string;
  updated_at: string;
}

export interface IncidentEhsItem {
  id: string;
  company_code: string;
  branch_uid: string;
  title: string;
  incident_date: string;
  incident_type: IncidentType;
  location: string;
  description: string;
  immediate_action: string;
  root_cause?: string;
  recurrence_prevention?: string;
  reporter_id: string;
  reporter_name: string;
  status: IncidentStatus;
  attachments?: EhsAttachment[];
  history?: EhsHistoryEntry[];
  created_at: string;
  updated_at: string;
}

export interface ReviewChecklistItem {
  item: string;
  checked: boolean;
  note?: string;
}

export interface ReviewSignature {
  signed_at: string;
  signed_by: string;
  signer_rank?: string;
  statement: string;
}

export interface EhsReviewItem {
  id: string;
  company_code: string;
  branch_uid: string;
  target_period: string;
  review_date: string;
  reviewer_id: string;
  reviewer_name: string;
  reviewer_rank: string;
  summary: string;
  checklist: ReviewChecklistItem[];
  budget_executed_amount?: number;
  accounting_voucher_date?: string;
  status: ReviewStatus;
  signature?: ReviewSignature;
  attachments?: EhsAttachment[];
  history?: EhsHistoryEntry[];
  created_at: string;
  updated_at: string;
}

export interface EhsSummary {
  totalRiskAssessments: number;
  pendingCountermeasures: number;
  nextReassessmentMonth: string;
  halfYearReviewStatus: string;
  overdueInspectionsCount: number;
  openIncidentsCount: number;
  wireframeText: string;
}
