'use client';

import React, { useState } from 'react';
import { X } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import type { Project, ProjectStatus } from '@/lib/projects/projectTypes';
import { ALLOWED_PROJECT_TRANSITIONS } from '@/lib/projects/projectStatus';
import { PROJECT_STATUS_LABELS } from './projectUiTypes';

interface ProjectStatusModalProps {
  project: Project;
  onClose: () => void;
  onSubmit: (targetStatus: ProjectStatus, note?: string) => Promise<boolean>;
}

export default function ProjectStatusModal({
  project,
  onClose,
  onSubmit,
}: ProjectStatusModalProps) {
  const { t } = useLanguage();
  const allowed = ALLOWED_PROJECT_TRANSITIONS[project.status] || [];

  const [targetStatus, setTargetStatus] = useState<ProjectStatus | ''>(allowed[0] || '');
  const [note, setNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetStatus) return;
    setIsSubmitting(true);
    setErrorMsg(null);

    const success = await onSubmit(targetStatus, note.trim() || undefined);
    setIsSubmitting(false);
    if (!success) {
      setErrorMsg(t('상태 변경에 실패했습니다. (회계 마감월 또는 권한 확인)'));
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-md p-6 shadow-xl space-y-4">
          <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-3">
            <h3 className="text-base font-bold text-neutral-900 dark:text-white">
              {t('프로젝트 상태 변경')}
            </h3>
            <button type="button" onClick={onClose} className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 cursor-pointer">
              <X className="w-5 h-5" />
            </button>
          </div>

          {errorMsg && (
            <div className="p-3 text-xs rounded-xl bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800">
              {errorMsg}
            </div>
          )}

          <div className="text-xs space-y-1">
            <span className="text-neutral-500">{t('현재 상태')}:</span>
            <span className="ml-2 font-bold text-neutral-900 dark:text-white">
              {PROJECT_STATUS_LABELS[project.status] || project.status}
            </span>
          </div>

          {allowed.length === 0 ? (
            <div className="p-4 text-center text-xs text-neutral-500">
              {t('더 이상 변경 가능한 상태가 없습니다 (종료/취소됨).')}
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block text-neutral-600 dark:text-neutral-400 mb-1.5 font-medium">
                  {t('변경할 상태 선택')}
                </label>
                <div className="space-y-2">
                  {allowed.map((st) => (
                    <label
                      key={st}
                      className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                        targetStatus === st
                          ? 'border-neutral-900 bg-neutral-50 dark:border-white dark:bg-neutral-800/80 font-bold'
                          : 'border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800/30'
                      }`}
                    >
                      <input
                        type="radio"
                        name="targetStatus"
                        value={st}
                        checked={targetStatus === st}
                        onChange={() => setTargetStatus(st)}
                        className="text-neutral-900 focus:ring-0"
                      />
                      <span>{t(PROJECT_STATUS_LABELS[st])}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-neutral-600 dark:text-neutral-400 mb-1 font-medium">
                  {t('변경 사유 / 메모')}
                </label>
                <textarea
                  rows={3}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={t('상태 변경 사유를 입력해 주세요.')}
                  className="w-full px-3 py-2 rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-white resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-neutral-100 dark:border-neutral-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                >
                  {t('취소')}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !targetStatus}
                  className="px-5 py-2 rounded-xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 font-semibold hover:bg-neutral-800 dark:hover:bg-neutral-100 disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? t('변경 중...') : t('상태 변경')}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </ModalPortal>
  );
}
