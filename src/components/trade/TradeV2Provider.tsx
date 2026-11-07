'use client';

import React, { createContext, useCallback, useContext } from 'react';
import { z } from 'zod';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useV2Query } from '@/hooks/v2/useV2Query';
import { v2Fetch, type V2Context } from '@/lib/v2/client';
import { toKstDateString } from '@/lib/kst';
import { uuid } from './tradeV2.schemas';

const identitySchema = z.object({ memberships: z.array(z.object({
  companyId: uuid, status: z.string(), validFrom: z.iso.date(), validTo: z.iso.date().nullable(),
})) });
const TradeContext = createContext<V2Context | null>(null);

export function useTradeContext(): V2Context {
  const context = useContext(TradeContext);
  return context ?? {};
}

export default function TradeV2Provider({ children }: { children: React.ReactNode }) {
  const { appUser, currentViewBranchId } = useAuth();
  const { t } = useLanguage();
  const account = `${appUser?.uid ?? ''}:${appUser?.company_code ?? ''}`;
  const load = useCallback(async (signal: AbortSignal) => {
    void account; // 계정 전환 때 이전 소속 정보를 즉시 폐기한다.
    return identitySchema.parse(await v2Fetch('/api/v2/me', { signal }));
  }, [account]);
  const identity = useV2Query(load);
  const today = toKstDateString();
  const companies = [...new Set(identity.data?.memberships.filter(member => member.status === 'ACTIVE' &&
    member.validFrom <= today && (!member.validTo || member.validTo >= today)).map(member => member.companyId))];
  const branch = currentViewBranchId && currentViewBranchId !== 'ALL' ? currentViewBranchId : null;
  const validBranch = !branch || uuid.safeParse(branch).success;

  if (identity.loading) return <p role="status">{t('불러오는 중...')}</p>;
  if (identity.error || companies.length !== 1 || !validBranch) return (
    <div role="alert" className="p-4 space-y-3">
      <p>{t('회사·지점 연결 정보를 확인할 수 없습니다. 소속 설정을 확인하세요.')}</p>
      <button type="button" onClick={() => void identity.refetch()} className="min-h-[44px] px-3 border rounded">{t('다시 시도')}</button>
    </div>
  );
  return <TradeContext.Provider value={{ companyId: companies[0], branchId: branch }}>
    <React.Fragment key={`${account}:${companies[0]}:${branch ?? ''}`}>{children}</React.Fragment>
  </TradeContext.Provider>;
}
