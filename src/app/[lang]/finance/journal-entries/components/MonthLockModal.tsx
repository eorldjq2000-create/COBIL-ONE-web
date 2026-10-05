'use client';

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { X, Lock, Unlock, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';
import { useMonthLock } from '@/hooks/finance/useMonthLock';

interface MonthLockModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function MonthLockModal({ isOpen, onClose }: MonthLockModalProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const isMasterOrAdmin = appUser?.role === 'master' || appUser?.role === 'admin';
  const { month, setMonth, lockStatus, loading, error, setMonthLock } = useMonthLock();
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmUnlock, setConfirmUnlock] = useState(false);

  if (!isOpen) return null;

  const handleToggleLock = async (targetLock: boolean) => {
    if (!targetLock && !confirmUnlock) {
      setConfirmUnlock(true);
      return;
    }
    setConfirmUnlock(false);
    setFeedback(null);
    const result = await setMonthLock(month, targetLock);
    if (result.success) {
      setFeedback({
        type: 'success',
        text: targetLock ? t('회계 월이 마감되었습니다.') : t('회계 월 마감이 해제되었습니다.'),
      });
    } else {
      setFeedback({ type: 'error', text: result.error || t('설정 변경에 실패했습니다.') });
    }
  };

  const isLocked = lockStatus?.locked === true;

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="bg-white dark:bg-neutral-900 rounded-xl shadow-xl w-full max-w-md p-6 relative">
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 p-1 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-2 mb-4">
            <Lock className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">{t('회계 월 마감 관리')}</h2>
          </div>

          <p className="text-sm text-neutral-600 dark:text-neutral-400 mb-4 leading-relaxed">
            {t('회계 마감 시 해당 월의 모든 전표 등록·수정·삭제 및 연동 쓰기가 차단됩니다.')}
          </p>

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                {t('대상 월 선택')}
              </label>
              <input
                type="month"
                value={month}
                onChange={(e) => { setMonth(e.target.value); setFeedback(null); setConfirmUnlock(false); }}
                className="w-full px-3 py-2 border rounded-lg border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="p-4 rounded-lg bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200 dark:border-neutral-700 flex items-center justify-between">
              <div>
                <span className="text-sm font-medium text-neutral-500 dark:text-neutral-400">{t('마감 상태')}: </span>
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                  isLocked ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300' : 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300'
                }`}>
                  {isLocked ? t('마감됨') : t('열림')}
                </span>
              </div>
              {lockStatus?.locked_at && (
                <div className="text-xs text-neutral-500">{new Date(lockStatus.locked_at).toLocaleDateString(undefined, { timeZone: 'Asia/Seoul' })}</div>
              )}
            </div>

            {confirmUnlock && (
              <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-lg text-xs text-amber-800 dark:text-amber-200">
                <p className="font-semibold mb-1">{t('마감된 월을 해제하시겠습니까?')}</p>
                <p className="mb-2">{t('마감 해제 시 수정 및 삭제가 가능해집니다.')}</p>
                <div className="flex gap-2">
                  <button type="button" onClick={() => handleToggleLock(false)} className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded font-medium">
                    {t('해제 확인')}
                  </button>
                  <button type="button" onClick={() => setConfirmUnlock(false)} className="px-2.5 py-1 bg-neutral-200 dark:bg-neutral-700 text-neutral-800 dark:text-neutral-200 rounded font-medium">
                    {t('취소')}
                  </button>
                </div>
              </div>
            )}

            {feedback && (
              <div className={`p-3 rounded-lg flex items-center gap-2 text-sm ${feedback.type === 'success' ? 'bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300' : 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300'}`}>
                {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
                <span>{feedback.text}</span>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-lg flex items-center gap-2 text-sm bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 border rounded-lg text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-sm font-medium"
              >
                {t('닫기')}
              </button>

              {isMasterOrAdmin && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleToggleLock(!isLocked)}
                  className={`px-4 py-2 rounded-lg text-white text-sm font-medium flex items-center gap-1.5 shadow-sm transition ${
                    isLocked ? 'bg-amber-600 hover:bg-amber-700' : 'bg-indigo-600 hover:bg-indigo-700'
                  }`}
                >
                  {loading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : isLocked ? (
                    <><Unlock className="w-4 h-4" />{t('마감 해제')}</>
                  ) : (
                    <><Lock className="w-4 h-4" />{t('월 마감 실행')}</>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
