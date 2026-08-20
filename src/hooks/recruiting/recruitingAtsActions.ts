export interface JobTemplate {
  id: string;
  name: string;
  questions: {
    id: string;
    type: 'text' | 'longtext' | 'multiple_choice';
    question: string;
    isRequired: boolean;
  }[];
  // eslint-disable-next-line no-restricted-syntax -- Firestore JobTemplates timestamp schema
  createdAt: any;
}

export interface JobPosting {
  id: string;
  title: string;
  position: string;
  minPay?: number;
  maxPay?: number;
  isComplianceChecked: boolean;
  templateId?: string;
  publicToken?: string;
  formSnapshot?: any[];
  status: 'ACTIVE' | 'CLOSED';
  deadline: string | null;
  experienceLevel: string[];
  education: string;
  employmentType: string;
  salaryDesc: string;
  location: string;
  // eslint-disable-next-line no-restricted-syntax -- Firestore JobPostings timestamp schema
  createdAt: any;
}

export interface Candidate {
  id: string;
  name: string;
  email: string;
  phone: string;
  stage: 'APPLIED' | 'SCREENING' | 'INTERVIEW' | 'HIRED' | 'REJECTED';
  talentPoolConsent: boolean;
  aiScore?: number;
  aiDecisionLog?: string;
  customAnswers?: Record<string, string>;
  resumeUrl?: string;
  photoUrl?: string;
  appliedAt: any;
  dataRetentionDaysLeft?: number;
}

export async function createRecruitingTemplate(
  company_code: string | undefined,
  templateName: string,
  questions: JobTemplate['questions']
) {
  if (!company_code) return;
  try {
    const res = await fetch('/api/hr/recruiting', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'CREATE_TEMPLATE',
        payload: { templateName, questions }
      })
    });
    if (!res.ok) throw new Error('Failed to create template');
  } catch (err) {
    console.error(err);
    alert('템플릿 생성 실패');
  }
}

export async function createRecruitingPosting(
  company_code: string | undefined,
  data: Partial<JobPosting>,
  templates: JobTemplate[],
  onSuccess: (id: string) => void
) {
  if (!company_code) return;
  
  let formSnapshot: any[] = [];
  if (data.templateId) {
    const tpl = templates.find(t => t.id === data.templateId);
    if (tpl) formSnapshot = tpl.questions;
  }

  try {
    const res = await fetch('/api/hr/recruiting', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'CREATE_POSTING',
        payload: { data: { ...data, formSnapshot } }
      })
    });
    if (!res.ok) throw new Error('Failed to create posting');
    const json = await res.json();
    if (json.id) onSuccess(json.id);
  } catch (err) {
    console.error(err);
    alert('채용 공고 생성 실패');
  }
}

export async function updateRecruitingCandidateStage(
  company_code: string | undefined,
  selectedPostingId: string | null,
  candidateId: string,
  newStage: Candidate['stage'],
  aiLog?: string
) {
  if (!company_code || !selectedPostingId) return;
  try {
    const res = await fetch('/api/hr/recruiting', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'UPDATE_CANDIDATE_STAGE',
        payload: { postingId: selectedPostingId, candidateId, stage: newStage, aiDecisionLog: aiLog }
      })
    });
    if (!res.ok) throw new Error('Failed to update stage');
  } catch (err) {
    console.error(err);
    alert('상태 변경 실패');
  }
}

export async function closeRecruitingPosting(
  company_code: string | undefined,
  postingId: string,
  publicToken?: string
) {
  if (!company_code) return;
  try {
    const res = await fetch('/api/hr/recruiting', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'CLOSE_POSTING',
        payload: { postingId, token: publicToken }
      })
    });
    if (!res.ok) throw new Error('Failed to close posting');
  } catch (err) {
    console.error(err);
    alert('공고 마감 실패');
  }
}

export async function updateRecruitingPosting(
  company_code: string | undefined,
  postingId: string,
  data: any,
  publicToken?: string
) {
  if (!company_code) return;
  try {
    const res = await fetch('/api/hr/recruiting', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'UPDATE_POSTING',
        payload: { postingId, data, token: publicToken }
      })
    });
    if (!res.ok) throw new Error('Failed to update posting');
  } catch (err) {
    console.error(err);
    alert('공고 수정 실패');
  }
}
