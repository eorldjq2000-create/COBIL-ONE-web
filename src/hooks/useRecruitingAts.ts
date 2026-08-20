import { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { collection, query, onSnapshot, doc, orderBy } from 'firebase/firestore';
import { useAuth } from '@/contexts/AuthContext';
import {
  JobTemplate,
  JobPosting,
  Candidate,
  createRecruitingTemplate,
  createRecruitingPosting,
  updateRecruitingCandidateStage,
  closeRecruitingPosting,
  updateRecruitingPosting
} from './recruiting/recruitingAtsActions';

export type { JobTemplate, JobPosting, Candidate };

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
    await createRecruitingTemplate(company_code, templateName, questions);
  };

  const createPosting = async (data: Partial<JobPosting>) => {
    if (!company_code) return;
    await createRecruitingPosting(company_code, data, templates, (newId) => setSelectedPostingId(newId));
  };

  const updateCandidateStage = async (candidateId: string, newStage: Candidate['stage'], aiLog?: string) => {
    if (!company_code || !selectedPostingId) return;
    await updateRecruitingCandidateStage(company_code, selectedPostingId, candidateId, newStage, aiLog);
  };

  const closePosting = async (postingId: string, publicToken?: string) => {
    if (!company_code) return;
    await closeRecruitingPosting(company_code, postingId, publicToken);
  };

  const updatePosting = async (postingId: string, data: any, publicToken?: string) => {
    if (!company_code) return;
    await updateRecruitingPosting(company_code, postingId, data, publicToken);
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
