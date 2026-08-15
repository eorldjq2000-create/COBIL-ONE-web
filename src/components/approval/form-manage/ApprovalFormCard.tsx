"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { FileText, Plane, Wallet, Edit2, Trash2, Eye } from 'lucide-react';
import { FormItem } from './types';

interface ApprovalFormCardProps {
  form: FormItem;
  onPreview: (form: FormItem) => void;
  onEditLine: (form: FormItem) => void;
  onDelete: (formId: string) => void;
}

export function ApprovalFormCard({
  form,
  onPreview,
  onEditLine,
  onDelete,
}: ApprovalFormCardProps) {
  const { t } = useLanguage();

  const Icon = form.doc_type === '휴가신청서' ? Plane : form.doc_type === '지출결의서' ? Wallet : FileText;
  const isDefaultForm = form.id === 'leave' || form.id === 'expense' || form.id === 'general' || form.id === 'contract';

  return (
    <div className="p-4 border border-gray-200 dark:border-neutral-800 rounded-xl hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors group bg-gray-50/40 dark:bg-neutral-950/40">
      <div className="flex justify-between items-start mb-3">
        <div className="p-2.5 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 rounded-lg">
          <Icon className="w-5 h-5" />
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
              form.is_active !== false
                ? 'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-400'
                : 'bg-gray-100 text-gray-500 dark:bg-neutral-800'
            }`}
          >
            {form.is_active !== false ? t('사용 중') : t('비활성')}
          </span>
          {isDefaultForm ? (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400">
              {t('기본 제공 양식')}
            </span>
          ) : (
            <button
              onClick={() => onDelete(form.id)}
              className="text-gray-400 hover:text-red-500 transition p-1 cursor-pointer"
              title="양식 삭제"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
      <h3 className="font-bold text-gray-900 dark:text-white mb-1">{t(form.title)}</h3>
      <p className="text-xs text-gray-500 line-clamp-2 min-h-[32px]">{t(form.desc || '')}</p>

      {form.default_approval_line && form.default_approval_line.length > 0 && (
        <div className="mt-2 text-[10px] text-indigo-600 dark:text-indigo-400 font-mono font-bold bg-indigo-50/50 dark:bg-indigo-950/30 p-1.5 rounded-md">
          {t('기본 결재선')}: {form.default_approval_line.map((s: any) => s.rank || s.role_title).join(' -> ')}
        </div>
      )}

      <div className="mt-4 pt-3 border-t border-gray-200/60 dark:border-neutral-800 flex justify-between">
        <button
          onClick={() => onPreview(form)}
          className="text-xs font-bold text-gray-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition flex items-center gap-1 cursor-pointer"
        >
          <Eye className="w-3.5 h-3.5" /> {t('미리보기')}
        </button>
        <button
          onClick={() => onEditLine(form)}
          className="text-xs font-bold text-gray-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition flex items-center gap-1 cursor-pointer"
        >
          <Edit2 className="w-3.5 h-3.5" /> {t('결재선 편집')}
        </button>
      </div>
    </div>
  );
}
