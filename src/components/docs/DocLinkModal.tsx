'use client';

import React, { useState } from 'react';
import { Link as LinkIcon, X } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { DocFolder } from '@/lib/docs/docTypes';

interface DocLinkModalProps {
  folders: DocFolder[];
  defaultFolderId: string;
  onClose: () => void;
  onSuccess: () => void;
}

export default function DocLinkModal({
  folders,
  defaultFolderId,
  onClose,
  onSuccess,
}: DocLinkModalProps) {
  const { t } = useLanguage();
  const [folderId, setFolderId] = useState(defaultFolderId || folders[0]?.id || '');
  const [type, setType] = useState<'APPROVAL' | 'TRADE'>('APPROVAL');
  const [sourceId, setSourceId] = useState('');
  const [title, setTitle] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folderId || !sourceId.trim()) return;

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/docs/link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          folder_id: folderId,
          type,
          source_id: sourceId.trim(),
          title: title.trim() || undefined,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (data.error === 'ALREADY_LINKED') {
          throw new Error(t('이미 해당 폴더에 연결된 문서입니다.'));
        }
        if (data.error === 'SOURCE_NOT_FOUND') {
          throw new Error(t('원본 문서를 찾을 수 없습니다. 문서 번호를 확인해 주세요.'));
        }
        if (data.error === 'FORBIDDEN') {
          throw new Error(t('원본 문서를 열람할 권한이 없습니다.'));
        }
        throw new Error(t('문서 연결에 실패했습니다.'));
      }

      onSuccess();
    } catch {
      setErrorMsg(t('연결 중 오류가 발생했습니다.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const sourceIdPlaceholder = type === 'APPROVAL' ? t('예: app-2026-001') : t('예: trade-doc-123');

  return (
    <ModalPortal>
      <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-md shadow-xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-100 dark:border-neutral-800">
            <h3 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
              <LinkIcon className="w-4 h-4 text-sky-600" />
              {t('기존 문서 연결')}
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
              <label className="block font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('폴더')}</label>
              <select
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
                className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-neutral-900 dark:text-neutral-100"
              >
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('연결 대상 종류')}</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setType('APPROVAL')}
                  className={`py-2 px-3 rounded-lg border text-center font-medium transition ${
                    type === 'APPROVAL'
                      ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                      : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400'
                  }`}
                >
                  {t('전자결재 첨부')}
                </button>
                <button
                  type="button"
                  onClick={() => setType('TRADE')}
                  className={`py-2 px-3 rounded-lg border text-center font-medium transition ${
                    type === 'TRADE'
                      ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                      : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400'
                  }`}
                >
                  {t('무역 서류')}
                </button>
              </div>
            </div>

            <div>
              <label className="block font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                {type === 'APPROVAL' ? t('결재 문서 ID') : t('무역 서류 ID')}
              </label>
              <input
                type="text"
                value={sourceId}
                onChange={(e) => setSourceId(e.target.value)}
                required
                placeholder={sourceIdPlaceholder}
                className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-neutral-900 dark:text-neutral-100"
              />
            </div>

            <div>
              <label className="block font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('표시 제목 (선택)')}</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t('비워두면 원본 제목 자동 적용')}
                className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-neutral-900 dark:text-neutral-100"
              />
            </div>

            <p className="text-[11px] text-neutral-400 leading-relaxed">
              {t('연결된 문서는 사내 문서함에 복사되지 않으며, 열람 시마다 원본 문서의 권한을 확인합니다.')}
            </p>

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
                disabled={!sourceId.trim() || isSubmitting}
                className="px-4 py-1.5 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-semibold rounded-lg shadow-xs transition"
              >
                {isSubmitting ? t('연결 중...') : t('연결')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
