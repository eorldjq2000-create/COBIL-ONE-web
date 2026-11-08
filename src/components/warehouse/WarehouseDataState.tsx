'use client';

import { useLanguage } from '@/contexts/LanguageContext';

export function WarehouseDataState({ loading, error, retry }: {
  loading: boolean; error: unknown; retry: () => unknown;
}) {
  const { t } = useLanguage();
  if (error) return <div role="alert" className="p-4 space-y-2 text-red-700 dark:text-red-300">
    <p>{t('데이터를 불러오지 못했습니다.')}</p>
    <button type="button" onClick={() => void retry()} className="min-h-11 px-3 border rounded">{t('다시 시도')}</button>
  </div>;
  if (loading) return <p role="status" className="p-4">{t('불러오는 중...')}</p>;
  return null;
}

export function WarehousePending({ label }: { label: string }) {
  const { t } = useLanguage();
  return <div className="p-3 rounded border border-amber-300 dark:border-amber-700 space-y-2">
    <p>{t(label)}</p>
    <button type="button" disabled className="min-h-11 px-3 border rounded opacity-60">{t('준비 중')}</button>
  </div>;
}
