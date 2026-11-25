import React from 'react'
import Link from 'next/link'
import { CreditCard, KeyRound, Wrench } from 'lucide-react'
import { toast } from "sonner"
import { useLanguage } from "@/contexts/LanguageContext";
import { useApiClient } from "@/lib/apiClient";
import { formatKstDate } from "@/lib/kst";
import { isBillingOwner } from '@/lib/billing/billingOwner';
import { AutoPayStatus } from '@/components/billing/AutoPayStatus';
import { PriceChangeBanner } from '@/components/billing/PriceChangeBanner';
import { isLocalInstallMode } from '@/lib/local/localMode';

interface SubscriptionSectionProps {
  appUser: any
  scheduledPlan: string | null
  router: any
}

export default function SubscriptionSection({
  appUser,
  scheduledPlan,
  router
}: SubscriptionSectionProps) {
  const { t, formatCurrency, routeLang } = useLanguage();
  const apiFetch = useApiClient();
  if (!isBillingOwner(appUser?.uid, appUser)) return null;

  if (isLocalInstallMode()) {
    return (
      <section className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
        <h2 className="text-xl font-bold mb-3 flex items-center gap-2 text-neutral-900 dark:text-white">
          <KeyRound className="w-5 h-5 text-blue-500" />
          {t('local.license.title')}
        </h2>
        <div className="bg-neutral-50 dark:bg-neutral-950 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 flex flex-col md:flex-row gap-4 items-start md:items-center justify-between">
          <div className="space-y-1">
            <p className="font-bold text-neutral-900 dark:text-white">{t('local.modal.codeLabel')}</p>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">{t('local.modal.subtitle')}</p>
          </div>
          <Link
            href={`/${routeLang}/local-tools`}
            className="inline-flex items-center gap-2 whitespace-nowrap px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg transition-colors text-sm"
          >
            <Wrench className="w-4 h-4" />
            {t('local.license.localToolsLink')}
          </Link>
        </div>
      </section>
    );
  }

  const handleCancelSubscription = async () => {
    const confirmed = window.confirm("정말로 구독을 해지하시겠습니까?\n해지하더라도 다음 결제일 전까지는 현재 혜택이 유지되며, 이후 기본(무료) 플랜으로 전환됩니다.")
    if (!confirmed) return
    try {
      const res = await apiFetch('/api/portone/cancel', {
        method: 'POST',
        body: JSON.stringify({})
      })
      
      const textData = await res.text()
      let data
      try {
        data = JSON.parse(textData)
      } catch (e) {
        console.error("Non-JSON response:", textData)
        toast.error(`서버오류: ${res.status} | ${textData.substring(0, 50)}`)
        return
      }

      if (res.ok) {
        const endDateStr = appUser?.subscription_end_date
          ? formatKstDate(appUser.subscription_end_date, 'dots')
          : ''
        const template = t(
          '자동결제가 해지되었습니다. {종료일}까지 이용할 수 있고, 환불은 약관에 따라 고객센터로 문의해 주세요.'
        )
        toast.success(template.replace('{종료일}', endDateStr))
      } else {
        toast.error(`해지 실패: ${data?.error || '알 수 없는 오류'}`)
      }
    } catch (error: any) {
      console.error("Cancel Subscription Error:", error)
      toast.error(`네트워크 오류: ${error?.message || '알 수 없는 네트워크 오류'}`)
    }
  }

  const handleResumeSubscription = async () => {
    const confirmed = window.confirm("해지했던 구독을 다시 살려내시겠습니까?\n기존에 등록된 카드로 만료일에 맞춰 결제가 다시 예약됩니다.")
    if (!confirmed) return
    try {
      const res = await apiFetch('/api/portone/resume', {
        method: 'POST',
        body: JSON.stringify({ 
          company_code: appUser.company_code,
          uid: appUser.uid
        })
      })
      const data = await res.json()
      if (res.ok) {
        toast.success("구독 해지가 철회되고 정상적으로 재구독 처리되었습니다! 페이지를 새로고침해주세요.")
      } else {
        toast.error(`재구독 실패: ${data.error}`)
      }
    } catch (error: any) {
      console.error("Resume Subscription Error:", error)
      toast.error("재구독 처리 중 오류가 발생했습니다: " + (error.message || error))
    }
  }

  const handleCancelDowngrade = async () => {
    const confirmed = window.confirm("다운그레이드 예약을 취소하시겠습니까?")
    if (confirmed) {
      try {
        const res = await apiFetch("/api/settings/subscription/cancel-downgrade", {
          method: "POST",
          body: JSON.stringify({})
        })
        if (!res.ok) throw new Error("API 요청 실패")
        toast.success("예약이 정상적으로 취소되었습니다. 페이지를 새로고침해주세요.")
      } catch (error) {
        console.error(error)
        toast.error("예약 취소 중 오류가 발생했습니다.")
      }
    }
  }

  const planLabel = appUser?.planType === 'COMPANY_15' || appUser?.planType === 'COMPANY_UNLIMITED' ? '프리미엄'
    : appUser?.planType === 'COMPANY_10' ? '프로' : appUser?.planType === 'COMPANY_5' ? '베이직' : '무료'
  const subStatusLabel = appUser?.subscriptionStatus === 'ACTIVE'
    ? (appUser?.auto_renew === false ? <span className="text-orange-500 font-bold">{t('해지 예약 (만료일까지 이용)')}</span> : <span className="text-green-600 font-bold">{t('정상 이용 중')}</span>)
    : appUser?.subscriptionStatus === 'CANCELED'
      ? (appUser?.subscription_end_date && new Date(appUser.subscription_end_date.seconds * 1000) > new Date()
        ? <span className="text-orange-500 font-bold">{t('해지예약 (만료 후 무료 전환)')}</span>
        : <span className="text-red-500 font-bold">{t('해지됨 (무료 전환 완료)')}</span>)
      : '무료 플랜'
  const scheduledPlanLabel = scheduledPlan === 'PREMIUM' ? '프리미엄' : scheduledPlan === 'PRO' ? '프로' : scheduledPlan === 'BASIC' ? '베이직' : '무료'

  return (
    <section className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
      <h2 className="text-xl font-bold mb-4 flex items-center gap-2 text-neutral-900 dark:text-white"><CreditCard className="w-5 h-5 text-blue-500" />{t('결제 및 구독 관리')}</h2>
      <PriceChangeBanner appUser={appUser} />
      <div className="bg-neutral-50 dark:bg-neutral-950 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 flex flex-col md:flex-row gap-6 items-center justify-between">
        <div>
          <h3 className="font-bold text-neutral-900 dark:text-white mb-1">{t('현재 요금제:')}{planLabel}</h3>
          <p className="text-neutral-500 dark:text-neutral-400 text-sm flex flex-col gap-0.5">
            <span>{t('상태:')}{subStatusLabel}</span>
            {scheduledPlan && appUser?.subscriptionStatus === 'ACTIVE' && (
              <span className="flex items-center gap-2">
                {t('예약된 다운그레이드:')}<span className="font-bold text-blue-600 dark:text-blue-400">{scheduledPlanLabel} {t('(다음 결제일부터 적용)')}</span>
                <button onClick={handleCancelDowngrade} className="px-2 py-0.5 text-xs bg-red-100 text-red-600 hover:bg-red-200 dark:bg-red-900/30 dark:text-red-400 dark:hover:bg-red-900/50 rounded transition-colors">{t('예약 취소')}</button>
              </span>
            )}
            {appUser?.subscription_end_date && (
              <span>{t('다음 결제일(만료일):')}<span className="font-bold text-neutral-900 dark:text-neutral-200">{formatKstDate(appUser.subscription_end_date, 'dots')}</span></span>
            )}
          </p>
        </div>
        <div className="flex flex-col gap-3 w-full md:w-auto">
          {appUser?.serviceCredits > 0 && (
            <div className="flex items-center justify-between md:justify-start gap-2 px-4 py-2 bg-green-50 dark:bg-green-900/10 border border-green-200 dark:border-green-900/30 rounded-lg">
              <span className="text-sm font-medium text-green-700 dark:text-green-400">{t('보유 크레딧')}</span>
              <span className="text-sm font-bold text-green-700 dark:text-green-400">{formatCurrency(appUser.serviceCredits)}</span>
            </div>
          )}
          <div className="flex gap-3 w-full md:w-auto">
            <button onClick={() => router.push('/billing')} className="flex-1 md:flex-none whitespace-nowrap px-4 py-2 bg-neutral-200 hover:bg-neutral-300 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 font-bold rounded-lg transition-colors text-sm">{t('요금제 변경')}</button>
            {appUser?.subscriptionStatus === 'ACTIVE' ? (
              <button onClick={handleCancelSubscription} className="flex-1 md:flex-none whitespace-nowrap px-4 py-2 border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-900/20 font-bold rounded-lg transition-colors text-sm">{t('구독 해지')}</button>
            ) : appUser?.subscriptionStatus === 'CANCELED' && appUser?.subscription_end_date && new Date(appUser.subscription_end_date.seconds * 1000) > new Date() ? (
              <button onClick={handleResumeSubscription} className="flex-1 md:flex-none whitespace-nowrap px-4 py-2 border border-green-500 text-green-600 hover:bg-green-50 dark:border-green-800 dark:text-green-400 dark:hover:bg-green-900/20 font-bold rounded-lg transition-colors text-sm shadow-sm">{t('구독 해지 철회 (재구독)')}</button>
            ) : null}
          </div>
        </div>
      </div>
      <AutoPayStatus appUser={appUser} />
    </section>
  )
}
