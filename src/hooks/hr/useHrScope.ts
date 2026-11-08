'use client';

import { useCallback } from 'react';
import { z } from 'zod';
import { useAuth } from '@/contexts/AuthContext';
import { useV2Query } from '@/hooks/v2/useV2Query';
import { v2Fetch } from '@/lib/v2/client';
import { toKstDateString } from '@/lib/kst';

const identitySchema = z.object({
  currentCompanyId: z.uuid().nullable().optional(),
  memberships: z.array(z.object({
    companyId: z.uuid(), memberId: z.uuid(), status: z.string(),
    validFrom: z.iso.date(), validTo: z.iso.date().nullable(),
  })),
});

export function useHrScope() {
  const auth = useAuth();
  const { me, currentViewBranchId } = auth;
  const selectedCompany = me?.currentCompanyId ?? auth.appUser?.company_id ?? undefined;
  const account = auth.currentUser?.id ?? auth.appUser?.uid ?? '';
  const load = useCallback(async (signal: AbortSignal) => {
    void account;
    return identitySchema.parse(await v2Fetch('/api/v2/me', { companyId: selectedCompany ?? undefined, signal }));
  }, [account, selectedCompany]);
  // Context가 준비되기 전에도 Supabase 토큰으로 조회할 수 있다. 프로필이 있으면 중복 조회하지 않는다.
  const query = useV2Query(load, !me && auth.loading !== true);
  const identity = me ?? query.data;
  const today = toKstDateString();
  const memberships = identity?.memberships.filter(member => member.status === 'ACTIVE' &&
    member.validFrom <= today && (!member.validTo || member.validTo >= today)) ?? [];
  const companies = [...new Set(memberships.map(member => member.companyId))];
  const companyId = selectedCompany ?? identity?.currentCompanyId ?? (companies.length === 1 ? companies[0] : undefined);
  const memberId = memberships.find(member => member.companyId === companyId)?.memberId;
  const branchId = !currentViewBranchId || ['HQ', 'ALL', '본사'].includes(currentViewBranchId)
    ? null : currentViewBranchId;
  const validBranch = branchId === null || (z.uuid().safeParse(branchId).success &&
    (!me?.profile || me.profile.branches.some(branch => branch.id === branchId)));
  const loading = auth.loading === true || (!me && query.loading);
  const error = auth.error ?? query.error;
  const enabled = Boolean(companyId && memberId && validBranch && !loading && !error);
  return {
    context: { companyId: companyId ?? undefined, branchId, enabled }, memberId, loading,
    error: error || (!loading && !enabled ? new Error('AUTH_SCOPE_UNAVAILABLE') : null),
  };
}
