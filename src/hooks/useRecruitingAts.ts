import { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { collection, query, onSnapshot, doc, setDoc, updateDoc, deleteDoc, Timestamp, orderBy } from 'firebase/firestore';
import { useAuth } from '@/contexts/AuthContext';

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

export function useRecruitingAts() {
  const { appUser } = useAuth();
  const company_code = appUser?.company_code;
  
  const [templates, setTemplates] = useState<JobTemplate[]>([]);
  const [postings, setPostings] = useState<JobPosting[]>([]);
  const [selectedPostingId, setSelectedPostingId] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [aiTokenBalance, setAiTokenBalance] = useState<number | null>(null);

  // 1. Fetch Templates & Postings & Company Settings
  useEffect(() => {
    if (!company_code) {
      setLoading(false);
      return;
    }

    const companyRef = doc(db, 'Companies', company_code);
    const unsubCompany = onSnapshot(companyRef, (docSnap) => {
      if (docSnap.exists()) {
        setAiTokenBalance(docSnap.data().ai_token_balance ?? 10000);
      }
    });

    const templatesRef = collection(db, 'Companies', company_code, 'JobTemplates');
    // eslint-disable-next-line no-restricted-syntax -- Firestore JobTemplates timestamp orderBy
    const qTemplates = query(templatesRef, orderBy('createdAt', 'desc'));
    const unsubTemplates = onSnapshot(qTemplates, (snap) => {
      setTemplates(snap.docs.map(d => ({ id: d.id, ...d.data() } as JobTemplate)));
    });

    const postingsRef = collection(db, 'Companies', company_code, 'JobPostings');
    // eslint-disable-next-line no-restricted-syntax -- Firestore JobPostings timestamp orderBy
    const qPostings = query(postingsRef, orderBy('createdAt', 'desc'));
    const unsubPostings = onSnapshot(qPostings, (snap) => {
      const posts = snap.docs.map(d => ({ id: d.id, ...d.data() } as JobPosting));
      setPostings(posts);
      
      // Auto-select first posting if none is selected
      setLoading(false);
    });

    return () => {
      unsubTemplates();
      unsubPostings();
      unsubCompany();
    };
  }, [company_code]); 



  // 2. Fetch Candidates for Selected Posting
  useEffect(() => {
    if (!company_code || !selectedPostingId) {
      setCandidates([]);
      return;
    }

    const candidatesRef = collection(db, 'Companies', company_code, 'JobPostings', selectedPostingId, 'Candidates');
    const qCandidates = query(candidatesRef, orderBy('appliedAt', 'desc'));
    const unsubCandidates = onSnapshot(qCandidates, (snap) => {
      const cands = snap.docs.map(d => {
        const data = d.data();
        
        // D-5 Calculate logic for Rejected
        let daysLeft = 365;
        if (data.stage === 'REJECTED' && !data.talentPoolConsent) {
          // eslint-disable-next-line no-restricted-syntax -- Firestore Candidates updatedAt schema
          const rejectedDate = data.updatedAt ? data.updatedAt.toDate() : (data.updated_at ? data.updated_at.toDate() : new Date());
          const expireDate = new Date(rejectedDate);
          expireDate.setDate(expireDate.getDate() + 5);
          const diff = Math.ceil((expireDate.getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24));
          daysLeft = diff > 0 ? diff : 0;
        }

        return {
          id: d.id,
          ...data,
          dataRetentionDaysLeft: daysLeft
        } as Candidate;
      });
      setCandidates(cands);
    });

    return () => unsubCandidates();
  }, [company_code, selectedPostingId]);

  // Actions via Serverless API (Zero-Trust)
  const createTemplate = async (templateName: string, questions: JobTemplate['questions']) => {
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
  };

  const createPosting = async (data: Partial<JobPosting>) => {
    if (!company_code) return;
    
    let formSnapshot = [];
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
      if (json.id) setSelectedPostingId(json.id);
    } catch (err) {
      console.error(err);
      alert('채용 공고 생성 실패');
    }
  };

  const updateCandidateStage = async (candidateId: string, newStage: Candidate['stage'], aiLog?: string) => {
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
  };

  const closePosting = async (postingId: string, publicToken?: string) => {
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
  };

  const updatePosting = async (postingId: string, data: any, publicToken?: string) => {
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
  };

  return {
    templates,
    postings,
    selectedPostingId,
    setSelectedPostingId,
    candidates,
    loading,
    createTemplate,
    createPosting,
    updatePosting,
    closePosting,
    updateCandidateStage,
    aiTokenBalance
  };
}
