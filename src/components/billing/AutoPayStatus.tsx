'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useFeatureFlags } from '@/contexts/FeatureFlagContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { useApiClient } from '@/lib/apiClient';
import { toast } from 'sonner';
import ModalPortal from '@/components/common/ModalPortal';
import { BILLING_CONSENT_VERSION } from '@/lib/legal/policyVersions';
import { isLocalInstallMode } from '@/lib/local/localMode';

interface AutoPayInfo {
  auto_pay?: boolean;
  status?: string;
  card_label?: string;
  next_charge_on?: string | null;
  locked_amount?: number;
  current_monthly_price?: number;
  has_active_billing_key?: boolean;
  end_reason?: string;
}

export function AutoPayStatus({ appUser: propUser }: { appUser?: any }) {
  const { isAutoPayReady } = useFeatureFlags();
  const { t, formatCurrency } = useLanguage();
  const { appUser: authUser } = useAuth();
  const appUser = propUser || authUser;
  const apiFetch = useApiClient();

  const [data, setData] = useState<AutoPayInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [showResumeModal, setShowResumeModal] = useState(false);
  const [resumeAgreed, setResumeAgreed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await apiFetch('/api/billing/auto-pay');
      if (res.ok) {
        const json = await res.json();
        setData(json);
      }
    } catch {
      // silent fetch fail
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  const localMode = isLocalInstallMode();

  useEffect(() => {
    if (!localMode && isAutoPayReady) {
      fetchData();
    }
  }, [localMode, isAutoPayReady, fetchData]);

  if (localMode || !isAutoPayReady || loading || !data) return null;

  const isAutoPayOn = Boolean(data.auto_pay);
  const hasActiveKey = Boolean(data.has_active_billing_key);
  const amountToDisplay = data.locked_amount ?? data.current_monthly_price ?? 0;

  const handleCancel = async () => {
    setIsSubmitting(true);
    try {
      const res = await apiFetch('/api/portone/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'USER_CANCEL' }),
      });
      if (res.ok) {
        toast.success(t('자동결제가 해지되었습니다.'));
        setShowCancelModal(false);
        fetchData();
      } else {
        toast.error(t('자동결제 해지 중 오류가 발생했습니다.'));
      }
    } catch {
      toast.error(t('자동결제 해지 중 오류가 발생했습니다.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResume = async () => {
    if (!resumeAgreed) return;
    setIsSubmitting(true);
    try {
      const res = await apiFetch('/api/portone/resume', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          company_code: appUser?.company_code,
          uid: appUser?.uid,
          consent: { version: BILLING_CONSENT_VERSION },
        }),
      });
      const resData = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success(t('자동결제가 정상적으로 재개되었습니다.'));
        setShowResumeModal(false);
        setResumeAgreed(false);
        fetchData();
      } else if (resData?.error === 'CONSENT_REQUIRED') {
        toast.error(t('자동결제 재개를 위한 약관 동의가 필요합니다.'));
      } else if (resData?.error === 'SUBSCRIPTION_NOT_ACTIVE') {
        toast.error(t('활성 상태의 구독이 아닙니다.'));
      } else {
        toast.error(t('자동결제 재개 중 오류가 발생했습니다.'));
      }
    } catch {
      toast.error(t('자동결제 재개 중 오류가 발생했습니다.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mt-4 p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/50 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-neutral-900 dark:text-neutral-100">{t('매월 자동결제')}</span>
            <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${isAutoPayOn ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300' : 'bg-neutral-200 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400'}`}>
              {isAutoPayOn ? t('자동결제 이용 중') : t('자동결제 해지됨')}
            </span>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            {isAutoPayOn ? `${t('등록 카드:')} ${data.card_label || t('등록된 카드')} | ${t('다음 결제일:')} ${data.next_charge_on || '-'} | ${t('예정 금액:')} ${formatCurrency(amountToDisplay)}${t('원')}` : t('자동결제가 비활성화되어 만료일에 갱신되지 않습니다.')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isAutoPayOn ? (
            <button type="button" onClick={() => setShowCancelModal(true)} className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-900/20 transition-colors">
              {t('자동결제 해지')}
            </button>
          ) : hasActiveKey ? (
            <button type="button" onClick={() => setShowResumeModal(true)} className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors">
              {t('자동결제 재개')}
            </button>
          ) : null}
        </div>
      </div>

      {showCancelModal && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl max-w-md w-full p-6 shadow-xl border border-neutral-200 dark:border-neutral-800 space-y-4">
              <h3 className="text-base font-bold text-neutral-900 dark:text-white">{t('자동결제 해지')}</h3>
              <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                {t('자동결제를 해지하시겠습니까? 해지하더라도 이번 결제 기간 만료일까지는 서비스가 정상 유지되며, 이후 추가 결제가 진행되지 않습니다.')}
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCancelModal(false)} disabled={isSubmitting} className="px-4 py-2 text-xs font-medium rounded-lg border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-300">
                  {t('취소')}
                </button>
                <button type="button" onClick={handleCancel} disabled={isSubmitting} className="px-4 py-2 text-xs font-medium rounded-lg bg-red-600 hover:bg-red-700 text-white">
                  {isSubmitting ? t('처리 중...') : t('해지하기')}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {showResumeModal && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl max-w-md w-full p-6 shadow-xl border border-neutral-200 dark:border-neutral-800 space-y-4">
              <h3 className="text-base font-bold text-neutral-900 dark:text-white">{t('자동결제 재개')}</h3>
              <div className="p-3 bg-neutral-50 dark:bg-neutral-950/50 rounded-lg text-xs space-y-1 text-neutral-700 dark:text-neutral-300">
                <p>• {t('현재 월 금액:')} <span className="font-semibold">{formatCurrency(data.current_monthly_price || 0)}{t('원')}</span></p>
                <p>• {t('다음 결제 예정일:')} <span className="font-semibold">{data.next_charge_on || '-'}</span></p>
              </div>
              <label className="flex items-start gap-2 cursor-pointer text-xs text-neutral-700 dark:text-neutral-300 font-medium">
                <input type="checkbox" checked={resumeAgreed} onChange={(e) => setResumeAgreed(e.target.checked)} className="mt-0.5 w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500" />
                <span>{t('위 내용을 확인했고 매월 자동결제에 동의합니다')}</span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => { setShowResumeModal(false); setResumeAgreed(false); }} disabled={isSubmitting} className="px-4 py-2 text-xs font-medium rounded-lg border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-300">
                  {t('취소')}
                </button>
                <button type="button" onClick={handleResume} disabled={!resumeAgreed || isSubmitting} className={`px-4 py-2 text-xs font-medium rounded-lg ${resumeAgreed && !isSubmitting ? 'bg-blue-600 hover:bg-blue-700 text-white' : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-400 cursor-not-allowed'}`}>
                  {isSubmitting ? t('처리 중...') : t('재개하기')}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
