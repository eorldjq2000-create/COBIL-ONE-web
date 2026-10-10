import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { type RecipientForm, recipientSourceHint } from './issueForm.logic';

interface RecipientFieldsProps {
  recipient: RecipientForm;
  source?: string | null;
  errors: Record<string, 'REQUIRED' | 'INVALID'>;
  onChange: (field: keyof RecipientForm, val: string) => void;
}

export function RecipientFields({ recipient, source, errors, onChange }: RecipientFieldsProps) {
  const { t } = useLanguage();
  const hint = recipientSourceHint(source, t);

  const getErrorText = (field: keyof RecipientForm) => {
    const err = errors[`recipient.${field}`];
    if (err === 'REQUIRED') return t('필수 항목입니다.');
    if (err === 'INVALID') return t('형식이 올바르지 않습니다.');
    return null;
  };

  return (
    <div className="space-y-2 bg-slate-50 dark:bg-slate-800/40 p-3 rounded-xl border border-neutral-200 dark:border-slate-700/60">
      <div className="flex items-center justify-between">
        <span className="font-bold text-xs text-slate-800 dark:text-slate-200">{t('받는 사람 정보')}</span>
        {hint && (
          <span className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/40 text-[10px] font-medium text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800/50">
            {hint}
          </span>
        )}
      </div>

      <div className="grid grid-cols-12 gap-2">
        <div className="col-span-12 sm:col-span-6">
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">{t('이름')}</label>
          <input
            type="text"
            value={recipient.name}
            onChange={(e) => onChange('name', e.target.value)}
            placeholder={t('받는 분 성함')}
            className="w-full min-h-[36px] sm:min-h-[32px] px-2.5 rounded-lg border border-neutral-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          />
          {getErrorText('name') && <p className="text-[10px] text-rose-500 mt-0.5">{getErrorText('name')}</p>}
        </div>

        <div className="col-span-12 sm:col-span-6">
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">{t('전화번호')}</label>
          <input
            type="text"
            value={recipient.phone}
            onChange={(e) => onChange('phone', e.target.value)}
            placeholder={t('전화번호 (숫자 또는 하이픈)')}
            className="w-full min-h-[36px] sm:min-h-[32px] px-2.5 rounded-lg border border-neutral-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs"
          />
          {getErrorText('phone') && <p className="text-[10px] text-rose-500 mt-0.5">{getErrorText('phone')}</p>}
        </div>
      </div>

      <div className="grid grid-cols-12 gap-2">
        <div className="col-span-12 sm:col-span-4">
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">{t('우편번호')}</label>
          <input
            type="text"
            value={recipient.zip}
            onChange={(e) => onChange('zip', e.target.value)}
            placeholder={t('우편번호 5자리')}
            className="w-full min-h-[36px] sm:min-h-[32px] px-2.5 rounded-lg border border-neutral-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs"
          />
          {getErrorText('zip') && <p className="text-[10px] text-rose-500 mt-0.5">{getErrorText('zip')}</p>}
        </div>

        <div className="col-span-12 sm:col-span-8">
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">{t('기본 주소')}</label>
          <input
            type="text"
            value={recipient.address}
            onChange={(e) => onChange('address', e.target.value)}
            placeholder={t('기본 주소 (5자 이상)')}
            className="w-full min-h-[36px] sm:min-h-[32px] px-2.5 rounded-lg border border-neutral-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          />
          {getErrorText('address') && <p className="text-[10px] text-rose-500 mt-0.5">{getErrorText('address')}</p>}
        </div>
      </div>

      <div>
        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">{t('상세 주소 (선택)')}</label>
        <input
          type="text"
          value={recipient.address_detail}
          onChange={(e) => onChange('address_detail', e.target.value)}
          placeholder={t('동·호수, 층 등 상세 주소')}
          className="w-full min-h-[36px] sm:min-h-[32px] px-2.5 rounded-lg border border-neutral-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
        />
        {getErrorText('address_detail') && <p className="text-[10px] text-rose-500 mt-0.5">{getErrorText('address_detail')}</p>}
      </div>
    </div>
  );
}
