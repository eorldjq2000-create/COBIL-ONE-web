"use client"

import React from 'react'
import AlarmCenter from "../AlarmCenter"
import NotificationPermissionTrigger from "../NotificationPermissionTrigger"
import { useLanguage } from "@/contexts/LanguageContext"
import { isHqBranch } from "@/lib/branch/isHqBranch"

interface Branch {
  id: string
  name: string
}

interface SidebarUserProfileProps {
  appUser: any
  branches: Branch[]
  currentViewBranchId: string | null
  setCurrentViewBranchId: (branchId: string | null) => void
}

export default function SidebarUserProfile({
  appUser,
  branches,
  currentViewBranchId,
  setCurrentViewBranchId,
}: SidebarUserProfileProps) {
  const { t } = useLanguage()

  return (
    <>
      {/* 사용자 프로필 카드 + 알람 센터 */}
      <div className="px-6 py-4 border-b-2 border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-950/50 flex justify-between items-center shrink-0">
        <div className="flex flex-col min-w-0 pr-2">
          {!appUser ? (
            <>
              <div className="text-sm font-bold text-neutral-900 dark:text-white truncate">{t('게스트님')}</div>
              <div className="text-xs text-neutral-500 truncate">{t('COBILONE 운영중입니다')}</div>
            </>
          ) : appUser?.role === 'admin' ? (
            <>
              <div className="text-sm font-bold text-neutral-900 dark:text-white truncate">{t('관리자')}</div>
              <div className="text-xs text-neutral-500 truncate">{t('시스템 관리자 (admin)')}</div>
            </>
          ) : (
            <>
              <div className="text-sm font-bold text-neutral-900 dark:text-white truncate">
                {appUser?.user_name || '사용자'}&nbsp;
                {appUser?.rank || (appUser?.role === 'master' ? '대표' : '직원')}
              </div>
              <div className="text-xs text-neutral-500 truncate">
                {appUser?.company_name || '회사'} ({appUser?.role})
              </div>
            </>
          )}
        </div>
        {appUser && <AlarmCenter />}
      </div>

      {/* 🚀 [Phase 12.0] 오프라인 PWA 알림 권한 획득 버튼 (User Gesture 제약 대응) */}
      <div className="px-6 pb-2 bg-neutral-50/50 dark:bg-neutral-950/50 shrink-0">
        <NotificationPermissionTrigger />
      </div>

      {/* 본사/마스터 전용: 데이터 조회 지점 선택 드롭다운 */}
      {appUser && (appUser.role === 'master' || appUser.custom_permissions?.canViewAllBranches) && (
        <div className="px-6 py-3 border-b-2 border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-950/50 shrink-0">
          <label htmlFor="sidebaruserprofile-select-1" className="block text-xs font-bold text-neutral-500 mb-1">{t('데이터 조회 지점 선택')}</label>
          <select id="sidebaruserprofile-select-1"
            value={currentViewBranchId || ''}
            onChange={(e) => setCurrentViewBranchId(e.target.value || null)}
            className="w-full text-sm p-1.5 border border-neutral-200 dark:border-neutral-700 rounded-md bg-white dark:bg-neutral-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">{t('📊 전체 지점 통합 보기')}</option>
            <option value="HQ">{t('본사 (HQ)')}</option>
            {branches
              .filter((b) => b.id !== '' && !isHqBranch(b.id))
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
          </select>
        </div>
      )}
    </>
  )
}
