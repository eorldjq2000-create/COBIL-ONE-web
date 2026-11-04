'use client';

import { useUsagePricing } from '@/hooks/useUsagePricing';
import { UsagePricingForm } from '@/components/usage-pricing/UsagePricingForm';
import { RefreshCw, Coins } from 'lucide-react';

export default function UsagePricingPage() {
  const {
    pricing,
    originalPricing,
    isSuperAdmin,
    loading,
    saving,
    updateField,
    savePricing,
    fetchPricing,
  } = useUsagePricing();

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-xl">
              <Coins className="w-5 h-5" />
            </div>
            <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">
              공용 사용량 요금 설정
            </h1>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1.5">
            새 기능 5개(택배·세금계산서·사내문서 AI·무역서류·배차)의 무료 포함량, 초과 코인 단가 및 과금 여부를 설정합니다.
          </p>
        </div>

        <button
          type="button"
          disabled={loading || saving}
          onClick={() => fetchPricing()}
          className="flex items-center gap-2 px-3.5 py-2 text-xs font-semibold bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 text-neutral-700 dark:text-neutral-300 rounded-xl transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          새로고침
        </button>
      </div>

      {loading ? (
        <div className="p-12 text-center text-xs text-neutral-500">
          사용량 요금 정책을 불러오는 중입니다...
        </div>
      ) : (
        <UsagePricingForm
          pricing={pricing}
          originalPricing={originalPricing}
          isSuperAdmin={isSuperAdmin}
          saving={saving}
          onUpdateField={updateField}
          onSave={() => savePricing()}
        />
      )}
    </div>
  );
}
