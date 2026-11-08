'use client';

import React, { createContext, useCallback, useContext } from 'react';
import { z } from 'zod';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useV2Query } from '@/hooks/v2/useV2Query';
import { v2Fetch } from '@/lib/v2/client';
import { toKstDateString } from '@/lib/kst';

export const v2Uuid = z.uuid();
const identitySchema = z.object({ memberships: z.array(z.object({
  companyId: v2Uuid, memberId: v2Uuid, status: z.string(),
  validFrom: z.string(), validTo: z.string().nullable(),
})) });

function useIdentity(enabled: boolean) {
  const { appUser, currentViewBranchId } = useAuth();
  const account = `${appUser?.uid ?? ''}:${appUser?.company_code ?? ''}`;
  const load = useCallback(async (signal: AbortSignal) => {
    void account;
    return identitySchema.parse(await v2Fetch('/api/v2/me', { signal }));
  }, [account]);
  const query = useV2Query(load, enabled);
  const today = toKstDateString();
  const members = query.data?.memberships.filter(member => member.status === 'ACTIVE' &&
    member.validFrom.slice(0, 10) <= today && (!member.validTo || member.validTo.slice(0, 10) >= today)) ?? [];
  const uniqueMembers = [...new Map(members.map(member => [`${member.companyId}:${member.memberId}`, member])).values()];
  const member = uniqueMembers.length === 1 ? uniqueMembers[0] : undefined;
  const branchId = currentViewBranchId && currentViewBranchId !== 'ALL' ? currentViewBranchId : null;
  const validBranch = branchId === null || v2Uuid.safeParse(branchId).success;
  const ready = Boolean(member && validBranch && !query.error);
  return {
    context: { companyId: member?.companyId, branchId },
    memberId: member?.memberId,
    ready, loading: query.loading,
    error: query.error || (!query.loading && !ready ? new Error('INVALID_MEMBERSHIP_SCOPE') : null),
    refetch: query.refetch,
  };
}

type Scope = ReturnType<typeof useIdentity>;
const CollaborationContext = createContext<Scope | null>(null);

export function useCollaborationV2() {
  const provided = useContext(CollaborationContext);
  const fallback = useIdentity(provided === null);
  return provided ?? fallback;
}

export default function CollaborationV2Provider({ children }: { children: React.ReactNode }) {
  const { t } = useLanguage();
  const scope = useIdentity(true);
  if (scope.loading) return <p role="status">{t('불러오는 중...')}</p>;
  if (!scope.ready) return <div role="alert" className="p-4 space-y-3">
    <p>{t('회사·지점 연결 정보를 확인할 수 없습니다. 소속 설정을 확인하세요.')}</p>
    <button type="button" onClick={() => void scope.refetch()}>{t('다시 시도')}</button>
  </div>;
  return <CollaborationContext.Provider value={scope}>
    <React.Fragment key={`${scope.context.companyId}:${scope.context.branchId}:${scope.memberId}`}>
      {children}
    </React.Fragment>
  </CollaborationContext.Provider>;
}
