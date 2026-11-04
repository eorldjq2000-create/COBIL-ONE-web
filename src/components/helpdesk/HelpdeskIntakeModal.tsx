'use client';

import React, { useState } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { CreateTicketInput, HelpdeskCategory, HelpdeskPriority } from '@/lib/helpdesk/types';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (input: CreateTicketInput) => Promise<void>;
}

export default function HelpdeskIntakeModal({
  isOpen,
  onClose,
  onSubmit,
}: Props) {
  const { t } = useLanguage();
  const [category, setCategory] = useState<HelpdeskCategory>('IT_EQUIPMENT');
  const [priority, setPriority] = useState<HelpdeskPriority>('NORMAL');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onSubmit({
        category,
        priority,
        title: title.trim(),
        content: content.trim(),
      });
      setTitle('');
      setContent('');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const getSlaInfo = (p: HelpdeskPriority) => {
    switch (p) {
      case 'URGENT':
        return t('긴급: 영업시간 기준 4시간 이내 처리 목표');
      case 'HIGH':
        return t('높음: 영업시간 기준 8시간(1영업일) 이내 처리 목표');
      case 'NORMAL':
        return t('보통: 영업시간 기준 24시간(3영업일) 이내 처리 목표');
      case 'LOW':
        return t('낮음: 영업시간 기준 40시간(5영업일) 이내 처리 목표');
      default:
        return '';
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
        <div className="bg-white rounded-lg shadow-xl w-full max-w-lg border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-800">
              {t('새 헬프데스크 티켓 등록')}
            </h3>
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-slate-600 text-sm font-semibold"
            >
              ✕
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('요청 분류')}
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as HelpdeskCategory)}
                  className="w-full text-xs border border-slate-300 rounded px-2.5 py-1.5 focus:ring-1 focus:ring-blue-500"
                >
                  <option value="IT_EQUIPMENT">{t('IT 장비/PC')}</option>
                  <option value="SOFTWARE">{t('소프트웨어/계정')}</option>
                  <option value="FACILITY">{t('시설/총무')}</option>
                  <option value="HR">{t('인사/노무')}</option>
                  <option value="GENERAL">{t('일반 문의')}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('우선순위')}
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as HelpdeskPriority)}
                  className="w-full text-xs border border-slate-300 rounded px-2.5 py-1.5 focus:ring-1 focus:ring-blue-500"
                >
                  <option value="LOW">{t('낮음')}</option>
                  <option value="NORMAL">{t('보통')}</option>
                  <option value="HIGH">{t('높음')}</option>
                  <option value="URGENT">{t('긴급')}</option>
                </select>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded p-2 text-[11px] text-slate-600">
              💡 {getSlaInfo(priority)}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t('제목')}
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t('요청 사항을 요약하여 작성하세요 (예: 노트북 배터리 교체)')}
                className="w-full text-xs border border-slate-300 rounded px-3 py-2 focus:ring-1 focus:ring-blue-500"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t('상세 내용')}
              </label>
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder={t('구체적인 증상, 장비 위치, 사번 등 처리 정보를 상세히 적어주세요.')}
                rows={4}
                className="w-full text-xs border border-slate-300 rounded px-3 py-2 focus:ring-1 focus:ring-blue-500"
                required
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded text-xs font-medium text-slate-600 hover:bg-slate-100"
                disabled={submitting}
              >
                {t('취소')}
              </button>
              <button
                type="submit"
                disabled={submitting || !title.trim() || !content.trim()}
                className="px-4 py-1.5 rounded text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {submitting ? t('등록 중...') : t('요청 등록')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
