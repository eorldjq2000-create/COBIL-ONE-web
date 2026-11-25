import React, { useEffect, useState } from 'react';
import { AlertCircle, Check, X } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useApiClient } from '@/lib/apiClient';
import { toast } from 'sonner';
import { isLocalInstallMode } from '@/lib/local/localMode';

interface PriceNotice {
  id: string;
  target_charge_on: string;
  sent_on: string;
  from_amount: number;
  to_amount: number;
  status: string;
}

interface PriceChangeBannerProps {
  appUser: any;
  onRefresh?: () => void;
}

export function PriceChangeBanner({ appUser, onRefresh }: PriceChangeBannerProps) {
  const { t, formatCurrency } = useLanguage();
  const apiFetch = useApiClient();
  const [activeNotice, setActiveNotice] = useState<PriceNotice | null>(null);
  const [loading, setLoading] = useState(false);

  const localMode = isLocalInstallMode();

  useEffect(() => {
    if (localMode) return;
    let mounted = true;
    async function fetchNotices() {
      try {
        const res = await apiFetch('/api/billing/price-notices');
        if (!res.ok) return;
        const data = await res.json();
        if (mounted && Array.isArray(data?.notices)) {
          const pending = data.notices.find((n: PriceNotice) => n.status === 'PENDING');
          setActiveNotice(pending || null);
        }
      } catch {
        // 무시
      }
    }
    if (appUser?.uid) fetchNotices();
    return () => { mounted = false; };
  }, [localMode, appUser?.uid, apiFetch]);

  if (localMode || !activeNotice) return null;

  const handleDecision = async (decision: 'AGREE' | 'DECLINE') => {
    if (decision === 'DECLINE') {
      const confirmed = window.confirm(
        t('구독료 인상을 거절하시면 정기결제가 해지되며 만료일까지 이용 후 자동 종료됩니다. 거절하시겠습니까?')
      );
      if (!confirmed) return;
    }

    try {
      setLoading(true);
      const res = await apiFetch(`/api/billing/price-notices/${activeNotice.target_charge_on}`, {
        method: 'POST',
        body: JSON.stringify({ decision, version: 'v1' }),
      });
      const data = await res.json();

      if (res.ok) {
        if (decision === 'AGREE') {
          toast.success(t('구독료 인상에 동의하셨습니다. 변경된 금액은 다음 결제일부터 적용됩니다.'));
        } else {
          toast.info(t('인상 거절로 인해 자동결제가 해지되었습니다.'));
        }
        setActiveNotice(null);
        if (onRefresh) onRefresh();
      } else {
        toast.error(data?.message || t('처리 중 오류가 발생했습니다.'));
      }
    } catch {
      toast.error(t('네트워크 오류가 발생했습니다.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mb-4 p-4 rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-700/60 dark:bg-amber-950/30">
      <div className="flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
        <div className="flex-1">
          <h4 className="font-bold text-amber-900 dark:text-amber-200 text-sm">
            {t('정기구독 요금 변경 안내')}
          </h4>
          <p className="text-amber-800 dark:text-amber-300 text-xs mt-1 leading-relaxed">
            {t('{날짜} 정기결제부터 월 구독료가 {이전금액}에서 {변경금액}으로 변경될 예정입니다.')
              .replace('{날짜}', activeNotice.target_charge_on)
              .replace('{이전금액}', formatCurrency(activeNotice.from_amount))
              .replace('{변경금액}', formatCurrency(activeNotice.to_amount))}
          </p>
          <div className="flex items-center gap-2 mt-3">
            <button
              onClick={() => handleDecision('AGREE')}
              disabled={loading}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              {t('인상 동의')}
            </button>
            <button
              onClick={() => handleDecision('DECLINE')}
              disabled={loading}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors disabled:opacity-50"
            >
              <X className="w-3.5 h-3.5" />
              {t('거절 (자동결제 해지)')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
