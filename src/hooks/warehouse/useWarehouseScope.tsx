'use client';

import React, { createContext, useCallback, useContext } from 'react';
import { z } from 'zod';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useV2Query } from '@/hooks/v2/useV2Query';
import { v2Fetch, type V2Context } from '@/lib/v2/client';
import { toKstDateString } from '@/lib/kst';
import { uuid } from './v2Schemas';

const identitySchema = z.object({ memberships: z.array(z.object({
  companyId: uuid, status: z.string(), validFrom: z.iso.date(), validTo: z.iso.date().nullable(),
})) });
interface WarehouseScope extends V2Context {
  enabled: boolean;
  loading: boolean;
  error: Error | null;
  refetch: () => Promise<void>;
}
const ScopeContext = createContext<WarehouseScope | null>(null);

export function useWarehouseScope(): WarehouseScope {
  const inherited = useContext(ScopeContext);
  const { appUser, currentViewBranchId } = useAuth();
  const account = `${appUser?.uid ?? ''}:${appUser?.company_code ?? ''}`;
  const load = useCallback(async (signal: AbortSignal) => {
    void account;
    return identitySchema.parse(await v2Fetch('/api/v2/me', { signal }));
  }, [account]);
  const identity = useV2Query(load, inherited === null);
  const today = toKstDateString();
  const companies = [...new Set(identity.data?.memberships.filter(member => member.status === 'ACTIVE' &&
    member.validFrom <= today && (!member.validTo || member.validTo >= today)).map(member => member.companyId))];
  const branch = currentViewBranchId && currentViewBranchId !== 'ALL' ? currentViewBranchId : null;
  const enabled = companies.length === 1 && (!branch || uuid.safeParse(branch).success);
  const error = identity.error ?? (!identity.loading && !enabled ? new Error('INVALID_SCOPE') : null);
  return inherited ?? {
    companyId: enabled ? companies[0] : undefined, branchId: branch,
    enabled, loading: identity.loading, error, refetch: identity.refetch,
  };
}

export function WarehouseScopeBoundary({ children }: { children: React.ReactNode }) {
  const scope = useWarehouseScope();
  const { t } = useLanguage();
  if (scope.loading) return <p role="status">{t('불러오는 중...')}</p>;
  if (!scope.enabled) return <div role="alert" className="p-6 space-y-3">
    <p>{t('회사·지점 연결 정보를 확인할 수 없습니다. 소속 설정을 확인하세요.')}</p>
    <button type="button" onClick={() => void scope.refetch()}>{t('다시 시도')}</button>
  </div>;
  return <ScopeContext.Provider value={scope}>
    <React.Fragment key={`${scope.companyId}:${scope.branchId ?? ''}`}>{children}</React.Fragment>
  </ScopeContext.Provider>;
}
