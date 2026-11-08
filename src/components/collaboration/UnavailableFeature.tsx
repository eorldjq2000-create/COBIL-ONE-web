'use client';

import { useLanguage } from '@/contexts/LanguageContext';

export default function UnavailableFeature({ title }: { title: string }) {
  const { t } = useLanguage();
  return <section className="rounded-xl border p-4 space-y-2">
    <h3 className="font-semibold">{t(title)}</h3>
    <p role="status" className="text-sm text-neutral-500">{t('준비 중')}</p>
    <button type="button" disabled className="rounded border px-3 py-2 opacity-50">{t('준비 중')}</button>
  </section>;
}
