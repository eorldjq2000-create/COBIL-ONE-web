'use client';

import { useLanguage } from '@/contexts/LanguageContext';
import type { QuotationFormState } from './useQuotationForm';
import type { QuotationMasterItem } from './useQuotations';

export default function QuotationItemsTable({ form, masterItems }: { form: QuotationFormState; masterItems: QuotationMasterItem[] }) {
  const { t } = useLanguage();
  return (
    <div className="space-y-3">
      <h3>{t('견적 품목 목록')}</h3>
      <button type="button" onClick={form.addItem}>{t('품목 추가')}</button>
      {form.items.map((item, index) => (
        <div key={index} className="grid sm:grid-cols-4 gap-3 rounded-xl border p-3">
          <label>{t('품목 선택')}
            <select required value={item.item_id} onChange={e => form.selectMasterItem(index, e.target.value)} className="w-full border rounded p-2 dark:bg-neutral-900">
              <option value="">{t('품목을 선택하세요')}</option>
              {masterItems.map(master => <option key={master.id} value={master.id}>{master.name} ({master.sku})</option>)}
            </select>
          </label>
          <label>{t('수량')}
            <input required type="text" inputMode="decimal" value={item.qty} onChange={e => form.changeItem(index, 'qty', e.target.value)} className="w-full border rounded p-2 dark:bg-neutral-900" />
          </label>
          <label>{t('단가 (원)')}
            <input required type="text" inputMode="decimal" value={item.unit_price} onChange={e => form.changeItem(index, 'unit_price', e.target.value)} className="w-full border rounded p-2 dark:bg-neutral-900" />
          </label>
          <button type="button" onClick={() => form.removeItem(index)} aria-label={t('품목 삭제')}>{t('삭제')}</button>
        </div>
      ))}
    </div>
  );
}
