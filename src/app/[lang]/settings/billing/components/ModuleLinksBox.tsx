import React from 'react';
import { catalogText } from '@/lib/subscription/catalogText';
import { getCatalogModule } from '@/lib/subscription/moduleCatalog';
import { previewLinks, selectedModuleIds } from '@/lib/subscription/modulePurchaseView';

export function ModuleLinksBox({
  owned,
  selected,
  t,
}: {
  owned: readonly string[];
  selected: Record<string, unknown>;
  t: (k: string) => string;
}) {
  const { willEnable, oneMore } = previewLinks(owned, selectedModuleIds(selected));
  if (willEnable.length === 0 && oneMore.length === 0) return null;

  const name = (id: string) => {
    const m = getCatalogModule(id);
    return m ? catalogText(t, m.nameKey, m.name) : id;
  };

  return (
    <section
      data-testid="module-links-box"
      aria-labelledby="module-links-title"
      className="rounded-2xl border border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20 p-5 space-y-3"
    >
      <h3 id="module-links-title" className="font-bold">{t('함께 쓰면 자동으로 연결돼요')}</h3>

      {willEnable.length > 0 && (
        <div data-testid="links-will-enable" className="space-y-1">
          <p className="text-sm font-semibold">{t('이번 구매로 켜지는 연결')}</p>
          <ul className="space-y-1">
            {willEnable.map((l) => (
              <li key={l.id} className="text-sm break-words">
                {catalogText(t, l.labelKey, l.labelKey)} ({l.requires.map(name).join(' + ')})
              </li>
            ))}
          </ul>
        </div>
      )}

      {oneMore.length > 0 && (
        <div data-testid="links-one-more" className="space-y-1">
          <p className="text-sm font-semibold">{t('하나만 더 사면 켜지는 연결')}</p>
          <ul className="space-y-1">
            {oneMore.map((l) => (
              <li key={l.id} className="text-sm break-words">
                {catalogText(t, l.labelKey, l.labelKey)} — {t('{module} 모듈을 추가하면').replace('{module}', name(l.missing))}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
