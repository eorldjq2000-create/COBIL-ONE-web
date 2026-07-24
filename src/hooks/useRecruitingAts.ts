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
  formSnapshot?: any[];
  status: 'ACTIVE' | 'CLOSED';
  createdAt: any;
}

export interface Candidate {
  id: string;
  name: string;
  email: string;
  phone: string;
  stage: 'APPLIED' | 'SCREENING' | 'INTERVIEW' | 'REJECTED';
  talentPoolConsent: boolean;
  aiScore?: number;
  aiDecisionLog?: string;
  customAnswers?: Record<string, string>;
  resumeUrl?: string;
  appliedAt: any;
  dataRetentionDaysLeft?: number;
}

export function useRecruitingAts() {
  const { appUser } = useAuth();
  const companyCode = appUser?.company_code;
  
  const [templates, setTemplates] = useState<JobTemplate[]>([]);
  const [postings, setPostings] = useState<JobPosting[]>([]);
  const [selectedPostingId, setSelectedPostingId] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(true);

  // 1. Fetch Templates & Postings
  useEffect(() => {
    if (!companyCode) {
      setLoading(false);
      return;
    }

    const templatesRef = collection(db, 'Companies', companyCode, 'JobTemplates');
    const qTemplates = query(templatesRef, orderBy('createdAt', 'desc'));
    const unsubTemplates = onSnapshot(qTemplates, (snap) => {
      setTemplates(snap.docs.map(d => ({ id: d.id, ...d.data() } as JobTemplate)));
    });

    const postingsRef = collection(db, 'Companies', companyCode, 'JobPostings');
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
    };
  }, [companyCode]); 

  // Fix: handle selectedPostingId in a separate effect so it doesn't cause loops
  useEffect(() => {
    if (postings.length > 0 && !selectedPostingId) {
      setSelectedPostingId(postings[0].id);
    }
  }, [postings, selectedPostingId]);

  // 2. Fetch Candidates for Selected Posting
  useEffect(() => {
    if (!companyCode || !selectedPostingId) {
      setCandidates([]);
      return;
    }

    const candidatesRef = collection(db, 'Companies', companyCode, 'JobPostings', selectedPostingId, 'Candidates');
    const qCandidates = query(candidatesRef, orderBy('appliedAt', 'desc'));
    const unsubCandidates = onSnapshot(qCandidates, (snap) => {
      const cands = snap.docs.map(d => {
        const data = d.data();
        
        // D-5 Calculate logic for Rejected
        let daysLeft = 365;
        if (data.stage === 'REJECTED' && !data.talentPoolConsent) {
          const rejectedDate = data.updatedAt ? data.updatedAt.toDate() : new Date();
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
  }, [companyCode, selectedPostingId]);

  // Actions
  const createTemplate = async (templateName: string, questions: JobTemplate['questions']) => {
    if (!companyCode) return;
    const ref = doc(collection(db, 'Companies', companyCode, 'JobTemplates'));
    await setDoc(ref, {
      name: templateName,
      questions,
      createdAt: Timestamp.now()
    });
  };

  const createPosting = async (data: Partial<JobPosting>) => {
    if (!companyCode) return;
    const ref = doc(collection(db, 'Companies', companyCode, 'JobPostings'));
    
    // Find template snapshot
    let formSnapshot = [];
    if (data.templateId) {
      const tpl = templates.find(t => t.id === data.templateId);
      if (tpl) formSnapshot = tpl.questions;
    }

    await setDoc(ref, {
      ...data,
      formSnapshot,
      status: 'ACTIVE',
      createdAt: Timestamp.now()
    });
    setSelectedPostingId(ref.id);
  };

  const updateCandidateStage = async (candidateId: string, newStage: Candidate['stage']) => {
    if (!companyCode || !selectedPostingId) return;
    const ref = doc(db, 'Companies', companyCode, 'JobPostings', selectedPostingId, 'Candidates', candidateId);
    await updateDoc(ref, {
      stage: newStage,
      updatedAt: Timestamp.now()
    });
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
    updateCandidateStage
  };
}
