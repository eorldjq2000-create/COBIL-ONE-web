'use client';

import { useCallback } from 'react';
import { z } from 'zod';
import { useAuth } from '@/contexts/AuthContext';
import { useV2Query } from '@/hooks/v2/useV2Query';
import { v2Fetch } from '@/lib/v2/client';
import { toKstDateString } from '@/lib/kst';

const uuid = z.string().uuid();
const identitySchema = z.object({ memberships: z.array(z.object({
  companyId: uuid,
  status: z.string(),
  validFrom: z.iso.date(),
  validTo: z.iso.date().nullable(),
})) });

export function useInventoryV2Scope() {
  const { appUser, currentViewBranchId } = useAuth();
  const account = JSON.stringify([appUser?.uid, appUser?.company_code]);
  const load = useCallback(async (signal: AbortSignal) => {
    void account;
    return identitySchema.parse(await v2Fetch('/api/v2/me', { signal }));
  }, [account]);
  const identity = useV2Query(load);
  const today = toKstDateString();
  const companies = [...new Set(identity.data?.memberships
    .filter(member => member.status === 'ACTIVE' && member.validFrom <= today &&
      (member.validTo === null || member.validTo >= today))
    .map(member => member.companyId))];
  const branchId = currentViewBranchId && currentViewBranchId !== 'ALL' ? currentViewBranchId : null;
  const validBranch = branchId === null || uuid.safeParse(branchId).success;
  const enabled = !identity.loading && !identity.error && companies.length === 1 && validBranch;

  return {
    context: { companyId: enabled ? companies[0] : undefined, branchId, enabled },
    key: JSON.stringify([account, companies, branchId]),
    loading: identity.loading,
    error: identity.error || (!identity.loading && !enabled
      ? new Error('회사·지점 연결 정보를 확인하세요.') : null),
    refetch: identity.refetch,
  };
}
