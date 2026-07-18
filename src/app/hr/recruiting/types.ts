export interface Candidate {
  id: string;
  name: string;
  position: string;
  stage: 'APPLIED' | 'SCREENING' | 'INTERVIEW' | 'REJECTED';
  dataRetentionDaysLeft: number;
  aiScore?: number;
  aiDecisionLog?: string;
}
