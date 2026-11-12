'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useLanguage } from '@/contexts/LanguageContext';
import { catalogText } from '@/lib/subscription/catalogText';
import { getCatalogModule } from '@/lib/subscription/moduleCatalog';
import { MODULE_LINKS } from '@/lib/subscription/moduleLinks';
import { PURCHASE_RESULT_KEY } from '@/lib/subscription/modulePurchaseView';

const MODULE_HOME: Record<string, string> = {
  core: 'dashboard', scm: 'scm', production: 'production', sales: 'sales',
  finance: 'finance', hr: 'hr', approval: 'approval', qms: 'production/qc',
};

export function ModulePurchaseResult() {
  const { t, lang } = useLanguage();
  const [result, setResult] = useState<{ modules: string[]; links: string[] } | null>(null);

  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(PURCHASE_RESULT_KEY);
      if (!raw) return;
      window.sessionStorage.removeItem(PURCHASE_RESULT_KEY);
      const v = JSON.parse(raw);
      if (Array.isArray(v?.modules) && Array.isArray(v?.links) && v.modules.length > 0) {
        const modules = v.modules.filter((m: unknown): m is string => typeof m === 'string');
        const links = v.links.filter((l: unknown): l is string => typeof l === 'string');
        if (modules.length > 0) setResult({ modules, links });
      }
    } catch { /* ignore */ }
  }, []);

  if (!result) return null;
  const name = (id: string) => {
    const m = getCatalogModule(id);
    return m ? catalogText(t, m.nameKey, m.name) : id;
  };
  const names = result.modules.map(name).join(', ');
  const linkPath = MODULE_HOME[result.modules[0]] ?? 'dashboard';
  const prefix = lang === 'JP' ? 'ja' : lang.toLowerCase();

  return (
    <section data-testid="module-purchase-result" role="status" className="rounded-2xl border border-green-300 dark:border-green-800 bg-green-50 dark:bg-green-950/20 p-5 space-y-3">
      <h3 className="font-bold">{t('{modules} 모듈이 열렸어요').replace('{modules}', names)}</h3>
      {result.links.length > 0 && (
        <div className="space-y-1">
          <p className="text-sm font-semibold">{t('지금 켜진 연결')}</p>
          <ul className="space-y-1">
            {result.links.map((linkId) => {
              const link = MODULE_LINKS.find((l) => l.id === linkId);
              return link ? <li key={linkId} className="text-sm break-words">{catalogText(t, link.labelKey, link.labelKey)}</li> : null;
            })}
          </ul>
        </div>
      )}
      <div className="flex items-center gap-3 pt-2">
        <Link href={`/${prefix}/${linkPath}`} className="rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 focus-visible:ring-2">
          {t('해당 메뉴로')}
        </Link>
        <button type="button" onClick={() => setResult(null)} className="rounded border px-4 py-2 focus-visible:ring-2">
          {t('닫기')}
        </button>
      </div>
    </section>
  );
}

export default ModulePurchaseResult;
