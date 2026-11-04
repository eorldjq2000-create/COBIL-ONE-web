import { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { logPiiView } from '@/lib/audit/accessBeacon';
import { collection, query, onSnapshot, doc, orderBy } from 'firebase/firestore';
import { useAuth } from '@/contexts/AuthContext';
import { canReadCandidates as checkCanReadCandidates } from '@/utils/permissions/hrReadGuards';
import { apiFetch } from '@/lib/apiClient';
import {
  JobTemplate, JobPosting, Candidate,
  createRecruitingTemplate, createRecruitingPosting,
  closeRecruitingPosting, updateRecruitingPosting
} from './recruiting/recruitingAtsActions';

export interface CandidateExtended extends Candidate {
  isExpired?: boolean;
  position?: string;
  experienceYears?: number;
  privacyPurgeDate?: string;
}

export type { JobTemplate, JobPosting, Candidate };

export function useRecruitingAts() {
  const { appUser } = useAuth();
  const company_code = appUser?.company_code;
  
  const [templates, setTemplates] = useState<JobTemplate[]>([]);
  const [postings, setPostings] = useState<JobPosting[]>([]);
  const [selectedPostingId, setSelectedPostingId] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<CandidateExtended[]>([]);
  const [loading, setLoading] = useState(true);
  const [aiTokenBalance, setAiTokenBalance] = useState<number | null>(null);

  const canReadCandidates = checkCanReadCandidates(appUser);

  useEffect(() => {
    if (!company_code) { setLoading(false); return; }

    const unsubCompany = onSnapshot(doc(db, 'Companies', company_code), (snap) => {
      if (snap.exists()) setAiTokenBalance(snap.data().ai_token_balance ?? 10000);
    });

    // eslint-disable-next-line no-restricted-syntax -- Firestore JobTemplates timestamp orderBy
    const qTemplates = query(collection(db, 'Companies', company_code, 'JobTemplates'), orderBy('createdAt', 'desc'));
    const unsubTemplates = onSnapshot(qTemplates, (snap) => {
      setTemplates(snap.docs.map(d => ({ id: d.id, ...d.data() } as JobTemplate)));
    });

    // eslint-disable-next-line no-restricted-syntax -- Firestore JobPostings timestamp orderBy
    const qPostings = query(collection(db, 'Companies', company_code, 'JobPostings'), orderBy('createdAt', 'desc'));
    const unsubPostings = onSnapshot(qPostings, (snap) => {
      const posts = snap.docs.map(d => ({ id: d.id, ...d.data() } as JobPosting));
      setPostings(posts);
      setLoading(false);
      setSelectedPostingId(prev => (prev && posts.some(p => p.id === prev) ? prev : (posts[0]?.id || null)));
    });

    return () => { unsubTemplates(); unsubPostings(); unsubCompany(); };
  }, [company_code]);

  useEffect(() => {
    if (!company_code || !selectedPostingId || !canReadCandidates) { setCandidates([]); return; }

    const qCandidates = query(collection(db, 'Companies', company_code, 'JobPostings', selectedPostingId, 'Candidates'), orderBy('appliedAt', 'desc'));
    const unsubCandidates = onSnapshot(qCandidates, (snap) => {
      const cands = snap.docs.map(d => {
        const data = d.data();
        let daysLeft = 365;
        if (data.stage === 'REJECTED' && !data.talentPoolConsent) {
          // eslint-disable-next-line no-restricted-syntax -- Firestore Candidates updatedAt schema
          const rej = data.updatedAt ? data.updatedAt.toDate() : (data.updated_at ? data.updated_at.toDate() : new Date());
          const exp = new Date(rej);
          exp.setDate(exp.getDate() + 5);
          const diff = Math.ceil((exp.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
          daysLeft = diff > 0 ? diff : 0;
        }

        let isExpired = data.isExpired === true;
        let appliedDate: Date | null = null;
        if (data.appliedAt) appliedDate = data.appliedAt.toDate ? data.appliedAt.toDate() : new Date(data.appliedAt);
        else if (data.created_at) appliedDate = data.created_at.toDate ? data.created_at.toDate() : new Date(data.created_at);
        if (appliedDate && !isNaN(appliedDate.getTime())) {
          if (Date.now() - appliedDate.getTime() >= 3 * 365 * 24 * 60 * 60 * 1000) isExpired = true;
        }

        return { id: d.id, ...data, dataRetentionDaysLeft: daysLeft, isExpired } as CandidateExtended;
      });
      setCandidates(cands);
      void logPiiView('hr.recruiting', { ids: cands.map(c => c.id).slice(0, 50) });
    }, (err) => { console.error('[Recruiting ATS] Candidates subscription error:', err); });

    return () => unsubCandidates();
  }, [company_code, selectedPostingId, canReadCandidates]);

  const createTemplate = async (templateName: string, questions: JobTemplate['questions']) => {
    if (company_code) await createRecruitingTemplate(company_code, templateName, questions);
  };

  const createPosting = async (data: Partial<JobPosting>) => {
    if (company_code) await createRecruitingPosting(company_code, data, templates, (newId) => setSelectedPostingId(newId));
  };

  const updateCandidateStage = async (candidateId: string, newStage: any, aiLog?: string) => {
    if (!company_code || !selectedPostingId) return false;
    try {
      const res = await apiFetch('/api/hr/recruiting', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'UPDATE_CANDIDATE_STAGE', payload: { postingId: selectedPostingId, candidateId, stage: newStage, aiDecisionLog: aiLog } })
      });
      return res.ok;
    } catch { return false; }
  };

  const purgeExpiredApplications = async (applicationIds: string[]) => {
    if (!company_code) return { success: false, status: 400, error: 'No company associated' };
    try {
      const res = await apiFetch('/api/hr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'PURGE_EXPIRED_APPLICATIONS', payload: { applicationIds } })
      });
      const data = await res.json().catch(() => ({}));
      return { success: res.ok, status: res.status, error: data.error };
    } catch (err: any) {
      return { success: false, status: 500, error: err.message || 'Network error' };
    }
  };

  const closePosting = async (postingId: string, publicToken?: string) => {
    if (company_code) await closeRecruitingPosting(company_code, postingId, publicToken);
  };

  const updatePosting = async (postingId: string, data: any, publicToken?: string) => {
    if (company_code) await updateRecruitingPosting(company_code, postingId, data, publicToken);
  };

  return {
    templates, postings, selectedPostingId, setSelectedPostingId,
    candidates, loading, createTemplate, createPosting,
    updatePosting, closePosting, updateCandidateStage,
    purgeExpiredApplications, aiTokenBalance, candidatesDenied: !canReadCandidates
  };
}
