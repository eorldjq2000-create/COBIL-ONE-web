'use client';

import { useCallback } from 'react';
import { z } from 'zod';
import { useAuth } from '@/contexts/AuthContext';
import { useV2Query } from '@/hooks/v2/useV2Query';
import { v2Fetch } from '@/lib/v2/client';
import { toKstDateString } from '@/lib/kst';

const identitySchema = z.object({ memberships: z.array(z.object({
  companyId: z.uuid(), memberId: z.uuid(), status: z.string(),
  validFrom: z.iso.date(), validTo: z.iso.date().nullable(),
})) });

export function useHrScope() {
  const { appUser, currentViewBranchId } = useAuth();
  const account = `${appUser?.uid ?? ''}:${appUser?.company_code ?? ''}`;
  const load = useCallback(async (signal: AbortSignal) => {
    void account;
    return identitySchema.parse(await v2Fetch('/api/v2/me', { signal }));
  }, [account]);
  const identity = useV2Query(load, Boolean(appUser));
  const today = toKstDateString();
  const memberships = identity.data?.memberships.filter(member => member.status === 'ACTIVE' &&
    member.validFrom <= today && (!member.validTo || member.validTo >= today)) ?? [];
  const companies = [...new Set(memberships.map(member => member.companyId))];
  const companyId = companies.length === 1 ? companies[0] : undefined;
  const member = memberships.find(item => item.companyId === companyId);
  const branchId = !currentViewBranchId || ['HQ', 'ALL', '본사'].includes(currentViewBranchId)
    ? null : currentViewBranchId;
  const validBranch = branchId === null || z.uuid().safeParse(branchId).success;
  const enabled = Boolean(companyId && member && validBranch);
  return {
    context: { companyId, branchId, enabled },
    memberId: member?.memberId,
    loading: identity.loading,
    error: identity.error || (!identity.loading && !enabled
      ? new Error('회사·지점 연결 정보를 확인할 수 없습니다.') : null),
  };
}
