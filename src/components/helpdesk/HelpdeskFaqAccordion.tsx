'use client';

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { HelpdeskFaq } from '@/lib/helpdesk/types';
import HelpdeskCategoryBadge from './HelpdeskCategoryBadge';

interface Props {
  faqs: HelpdeskFaq[];
}

export default function HelpdeskFaqAccordion({ faqs }: Props) {
  const { t } = useLanguage();
  const [openId, setOpenId] = useState<string | null>(null);

  if (!faqs || faqs.length === 0) return null;

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-4 mt-6">
      <h3 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-1.5">
        <span>❓ {t('자주 묻는 질문 (FAQ)')}</span>
      </h3>
      <div className="space-y-2">
        {faqs.map((faq) => {
          const isOpen = openId === faq.id;
          return (
            <div
              key={faq.id}
              className="border border-slate-200 rounded-md overflow-hidden text-xs"
            >
              <button
                type="button"
                onClick={() => setOpenId(isOpen ? null : faq.id)}
                className="w-full flex items-center justify-between p-3 text-left font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 transition-colors"
              >
                <div className="flex items-center gap-2">
                  <HelpdeskCategoryBadge category={faq.category} />
                  <span>{faq.question}</span>
                </div>
                <span className="text-slate-400 font-bold ml-2">
                  {isOpen ? '▲' : '▼'}
                </span>
              </button>
              {isOpen && (
                <div className="p-3 bg-white text-slate-700 leading-relaxed border-t border-slate-100 whitespace-pre-wrap">
                  {faq.answer}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
