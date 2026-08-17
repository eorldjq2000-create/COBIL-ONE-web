"use client"

import React, { useState } from 'react'
import { AlertTriangle, Bell, BellRing, BellOff } from 'lucide-react'
import { useLanguage } from "@/contexts/LanguageContext";
import { useFcmToken } from "@/hooks/useFcmToken";

interface AlarmCenterSectionProps {
  appUser: any
  enableAbnormalQty: boolean
  setEnableAbnormalQty: (v: boolean) => void
  abnormalQtyThreshold: number
  setAbnormalQtyThreshold: (v: number) => void
  isSavingAlarms: boolean
  handleSaveAlarmSettings: () => void
}

export default function AlarmCenterSection({
  appUser,
  enableAbnormalQty,
  setEnableAbnormalQty,
  abnormalQtyThreshold,
  setAbnormalQtyThreshold,
  isSavingAlarms,
  handleSaveAlarmSettings
}: AlarmCenterSectionProps) {
  const { t } = useLanguage();
  const { token, notificationPermissionStatus, requestPermission } = useFcmToken();
  const [isRequestingFcm, setIsRequestingFcm] = useState(false);

  if (appUser?.role !== "master") return null

  const handleToggleFcmPermission = async () => {
    setIsRequestingFcm(true);
    try {
      await requestPermission();
    } finally {
      setIsRequestingFcm(false);
    }
  };

  return (
    <section className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
      <h2 className="text-xl font-bold mb-4 flex items-center gap-2 text-neutral-900 dark:text-white">
        <AlertTriangle className="w-5 h-5 text-purple-500" />
        {t('알람 센터 설정')}
      </h2>

      {/* FCM Push Notification Consent Card */}
      <div className="mb-6 bg-purple-50 dark:bg-purple-950/40 p-5 rounded-xl border border-purple-200 dark:border-purple-900/50 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          {notificationPermissionStatus === 'granted' ? (
            <BellRing className="w-6 h-6 text-purple-600 dark:text-purple-400 mt-1 flex-shrink-0" />
          ) : (
            <BellOff className="w-6 h-6 text-neutral-400 mt-1 flex-shrink-0" />
          )}
          <div>
            <h3 className="font-bold text-neutral-900 dark:text-white text-base">
              {t('브라우저 실시간 FCM 푸시 알림')}
            </h3>
            <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">
              {notificationPermissionStatus === 'granted' 
                ? t('현재 기기에 웹 푸시 토큰이 등록되어 중요 알림(재고, 결제, 수동검토)을 실시간 수신 중입니다.')
                : t('브라우저 권한을 승인하고 푸시 토큰을 등록해야 업무 알림을 수신할 수 있습니다.')}
            </p>
            {token && (
              <span className="inline-block mt-2 px-2 py-0.5 text-[10px] bg-purple-200 dark:bg-purple-900 text-purple-800 dark:text-purple-200 rounded font-mono truncate max-w-xs">
                Token: {token.substring(0, 20)}...
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={handleToggleFcmPermission}
          disabled={isRequestingFcm}
          className={`px-4 py-2 text-xs font-bold rounded-xl shadow transition whitespace-nowrap flex items-center gap-1.5 ${
            notificationPermissionStatus === 'granted'
              ? "bg-purple-600 text-white hover:bg-purple-700"
              : "bg-neutral-900 text-white hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200"
          }`}
        >
          <Bell className="w-4 h-4" />
          {isRequestingFcm
            ? t('요청 중...')
            : notificationPermissionStatus === 'granted'
            ? t('푸시 토큰 재갱신')
            : t('웹 푸시 알림 허용')}
        </button>
      </div>

      <div className="bg-neutral-50 dark:bg-neutral-950 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-6">
        <div className="flex flex-col gap-1">
          <label className="flex items-center gap-3 cursor-pointer">
            <input 
              type="checkbox" 
              checked={enableAbnormalQty}
              onChange={(e) => setEnableAbnormalQty(e.target.checked)}
              className="w-5 h-5 rounded border-neutral-300 text-purple-600 focus:ring-purple-500 cursor-pointer"
            />
            <span className="font-bold text-neutral-900 dark:text-neutral-100">{t('이상 수량 발생 알람 활성화')}</span>
          </label>
          <p className="text-sm text-neutral-500 pl-8">{t('작업자가 특정 수량 이상을 한 번에 입/출고할 경우 관리자에게 알람을 보냅니다.')}</p>
        </div>

        {enableAbnormalQty && (
          <div className="pl-8 flex items-center gap-3">
            <label htmlFor="abnormal-qty-threshold-input" className="text-sm font-bold text-neutral-700 dark:text-neutral-300">{t('기준 수량:')}</label>
            <div className="relative">
              <input id="abnormal-qty-threshold-input" 
                type="number" 
                value={abnormalQtyThreshold}
                onChange={(e) => setAbnormalQtyThreshold(Number(e.target.value))}
                className="w-24 px-3 py-1.5 border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black text-neutral-900 dark:text-white text-right pr-6 focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm"
              />
              <span className="absolute right-2 top-1/2 -translate-y-1/2 text-neutral-500 text-xs font-bold">{t('개')}</span>
            </div>
          </div>
        )}

        <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 flex justify-end">
          <button 
            onClick={handleSaveAlarmSettings}
            disabled={isSavingAlarms}
            className="px-5 py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-lg transition-colors disabled:opacity-50 flex items-center gap-2 text-sm"
          >
            {isSavingAlarms ? "저장 중..." : "설정 저장"}
          </button>
        </div>
      </div>
    </section>
  )
}
