'use client';

import { useLanguage } from '@/contexts/LanguageContext';

export default function V2LoadState({ loading, error, retry }: {
  loading?: boolean; error?: unknown; retry?: () => unknown;
}) {
  const { t } = useLanguage();
  if (error) return <div role="alert" className="p-3 rounded border border-rose-300">
    <p>{t('정보를 불러오지 못했습니다. 다시 시도하세요.')}</p>
    {retry && <button type="button" onClick={() => void retry()}>{t('다시 시도')}</button>}
  </div>;
  return loading ? <p role="status">{t('불러오는 중...')}</p> : null;
}
