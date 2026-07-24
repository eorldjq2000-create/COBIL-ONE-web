export interface Candidate {
  id: string;
  name: string;
  position: string;
  stage: 'APPLIED' | 'SCREENING' | 'INTERVIEW' | 'HIRED' | 'REJECTED';
  dataRetentionDaysLeft: number;
  aiScore?: number;
  aiDecisionLog?: string;
}
