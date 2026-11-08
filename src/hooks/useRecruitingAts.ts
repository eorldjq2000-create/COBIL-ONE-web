'use client';

import { useState } from 'react';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { useHrRows } from './hr/useHrRows';
import { postingSchema, candidateSchema, applicationSchema, createPostingSchema,
  updateRecruitingCandidateStage, type JobTemplate, type JobPosting, type Candidate } from './recruiting/recruitingAtsActions';

export type { JobTemplate, JobPosting, Candidate };
export type CandidateExtended = Candidate;

export function useRecruitingAts() {
  const [selectedPostingId, setSelectedPostingId] = useState<string | null>(null);
  const postings = useHrRows('job-postings', postingSchema);
  const candidates = useHrRows('candidates', candidateSchema);
  const applications = useHrRows('applications', applicationSchema, { job_posting_id: selectedPostingId }, Boolean(selectedPostingId));
  const mutation = useV2Mutation('job-postings', postings.context);
  const createPosting = async (input: Parameters<typeof createPostingSchema.parse>[0]) => {
    if (!postings.context.enabled) throw new Error('회사·지점을 선택하세요.');
    await mutation.mutate(createPostingSchema.parse(input));
    await postings.refetch();
  };
  const updateCandidateStage = async (applicationId: string, to: string) => {
    const application = applications.data?.find(item => item.id === applicationId);
    if (!application || !applications.context.enabled) throw new Error('지원서를 선택하세요.');
    await updateRecruitingCandidateStage(applications.context, application, to);
    await applications.refetch();
  };
  return { postings: postings.data ?? [], candidates: candidates.data ?? [], applications: applications.data ?? [],
    selectedPostingId, setSelectedPostingId, createPosting, updateCandidateStage, saving: mutation.loading,
    loading: postings.loading || candidates.loading || applications.loading,
    error: postings.error || candidates.error || applications.error };
}
