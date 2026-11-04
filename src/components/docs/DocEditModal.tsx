'use client';

import React, { useState } from 'react';
import { Pencil, ShieldAlert, X } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { DocumentItem } from '@/lib/docs/docTypes';

interface DocEditModalProps {
  doc: DocumentItem;
  onClose: () => void;
  onSuccess: () => void;
}

export default function DocEditModal({ doc, onClose, onSuccess }: DocEditModalProps) {
  const { t } = useLanguage();
  const [title, setTitle] = useState(doc.title);
  const [description, setDescription] = useState(doc.description || '');
  const [tags, setTags] = useState((doc.tags || []).join(', '));
  const [legalHold, setLegalHold] = useState(Boolean(doc.legal_hold));
  const [retentionUntil, setRetentionUntil] = useState(doc.retention_until || '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const tagList = tags.split(',').map((s) => s.trim()).filter(Boolean);
      const res = await fetch(`/api/docs/${doc.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          tags: tagList,
          legal_hold: legalHold,
          retention_until: retentionUntil || null,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'UPDATE_FAILED');
      }

      onSuccess();
    } catch {
      setErrorMsg(t('수정 중 오류가 발생했습니다.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-md shadow-xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-100 dark:border-neutral-800">
            <h3 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
              <Pencil className="w-4 h-4 text-indigo-600" />
              {t('문서 정보 수정')}
            </h3>
            <button type="button" onClick={onClose} className="text-neutral-400 hover:text-neutral-600">
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
            {errorMsg && (
              <div className="p-2.5 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 rounded-lg">
                {errorMsg}
              </div>
            )}

            <div>
              <label className="block font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('제목')}</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-neutral-900 dark:text-neutral-100"
              />
            </div>

            <div>
              <label className="block font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('태그')}</label>
              <input
                type="text"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder={t('쉼표(,)로 구분')}
                className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-neutral-900 dark:text-neutral-100"
              />
            </div>

            <div>
              <label className="block font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('설명')}</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-neutral-900 dark:text-neutral-100"
              />
            </div>

            <div>
              <label className="block font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('보존 기한 (선택)')}</label>
              <input
                type="date"
                value={retentionUntil}
                onChange={(e) => setRetentionUntil(e.target.value)}
                className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-neutral-900 dark:text-neutral-100"
              />
            </div>

            <div className="flex items-center gap-2 p-3 bg-neutral-50 dark:bg-neutral-800/60 rounded-xl border border-neutral-200 dark:border-neutral-700">
              <input
                type="checkbox"
                id="legal_hold_chk"
                checked={legalHold}
                onChange={(e) => setLegalHold(e.target.checked)}
                className="rounded border-neutral-300 text-amber-600 focus:ring-amber-500"
              />
              <label htmlFor="legal_hold_chk" className="flex items-center gap-1.5 font-medium text-neutral-800 dark:text-neutral-200 cursor-pointer">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
                {t('법적 보존 (Legal Hold) 설정 — 삭제 및 보관 금지')}
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-neutral-100 dark:border-neutral-800">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="px-3 py-1.5 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg"
              >
                {t('취소')}
              </button>
              <button
                type="submit"
                disabled={!title.trim() || isSubmitting}
                className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold rounded-lg shadow-xs transition"
              >
                {isSubmitting ? t('저장 중...') : t('저장')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
