'use client';

import { useLanguage } from '@/contexts/LanguageContext';

export default function HrPending({ title, actions = [] }: { title: string; actions?: string[] }) {
  const { t } = useLanguage();
  return <section className="p-6 space-y-3 rounded-xl border border-neutral-300 dark:border-neutral-700">
    <h2 className="font-bold">{t(title)}</h2>
    <p role="status">{t('준비 중')} · {t('자원 보강 및 정책 확정이 필요합니다.')}</p>
    {actions.map(action => <button type="button" key={action} disabled className="min-h-[44px] px-4 border rounded opacity-60">
      {t(action)} · {t('준비 중')}
    </button>)}
  </section>;
}
