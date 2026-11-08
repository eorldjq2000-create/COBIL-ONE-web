'use client';

import { useLanguage } from '@/contexts/LanguageContext';
import { useHrRows } from '@/hooks/hr/useHrRows';
import { policySchema } from '@/hooks/hr/hrSchemas';
import HrPending from './HrPending';

export function LeavePolicyPanel(_props: { onPolicyChanged?: () => void; onNavigateToStaff?: () => void }) {
  const { t } = useLanguage();
  const query = useHrRows('leave-policies', policySchema);
  return <section className="space-y-3">
    <h3>{t('휴가 정책')}</h3>
    {query.error && <p role="alert">{t('휴가 정책을 불러오지 못했습니다.')}</p>}
    <ul>{query.data?.map(policy => <li key={policy.id}>{policy.name} · {policy.code} · {policy.valid_from} ~ {policy.valid_to ?? t('종료일 없음')}</li>)}</ul>
    <HrPending title={t("휴가 부여 방식·미리보기·정책 변경")} actions={['정책 변경']} />
  </section>;
}
