"use client"

import React, { useState } from 'react'
import { Users, CreditCard, KeyRound, History } from 'lucide-react'
import CompanyInfoTab from './CompanyInfoTab'
import CompanySubscriptionTab from './CompanySubscriptionTab'
import CompanyApiConfigTab from './CompanyApiConfigTab'
import CompanyLogsTab from './CompanyLogsTab'

interface CompanyInlineTabPanelProps {
  company: any
  companyMembers: any[]
  masterUser: any
  handleOpenAdjustModal: (company: any, e: React.MouseEvent) => void
  handleCancel: (uid: string, company: string) => void
  openExtendModal: (uid: string) => void
  isProcessing: boolean
  formatDate: (timestamp: any) => string
}

export default function CompanyInlineTabPanel({
  company,
  companyMembers,
  masterUser,
  handleOpenAdjustModal,
  handleCancel,
  openExtendModal,
  isProcessing,
  formatDate
}: CompanyInlineTabPanelProps) {
  const [activeSubTab, setActiveSubTab] = useState<'info' | 'subscription' | 'api' | 'logs'>('info')

  const TABS = [
    { id: 'info', label: '기업 기본정보 & 사원', icon: Users },
    { id: 'subscription', label: '구독 & 크레딧 제어', icon: CreditCard },
    { id: 'api', label: 'API 연동 & 온오프', icon: KeyRound },
    { id: 'logs', label: '관리자 감사 로그', icon: History },
  ]

  return (
    <div className="space-y-4">
      {/* 4대 가로 인라인 탭 바 */}
      <div className="flex border-b border-neutral-200 dark:border-neutral-800 gap-2 pb-1">
        {TABS.map((tab) => {
          const Icon = tab.icon
          const isActive = activeSubTab === tab.id
          return (
            <button
              key={tab.id}
              onClick={(e) => {
                e.stopPropagation()
                setActiveSubTab(tab.id as any)
              }}
              className={`flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-t-xl transition-all border-b-2 ${
                isActive
                  ? 'border-indigo-600 bg-white dark:bg-neutral-900 text-indigo-600 dark:text-indigo-400 shadow-2xs'
                  : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          )
        })}
      </div>

      {/* Lazy Loading 방식: activeSubTab 선택 시에만 개별 탭 컴포넌트 렌더링 */}
      <div className="pt-2">
        {activeSubTab === 'info' && (
          <CompanyInfoTab company={company} companyMembers={companyMembers} masterUser={masterUser} />
        )}
        {activeSubTab === 'subscription' && (
          <CompanySubscriptionTab
            company={company}
            handleOpenAdjustModal={handleOpenAdjustModal}
            handleCancel={handleCancel}
            openExtendModal={openExtendModal}
            isProcessing={isProcessing}
            formatDate={formatDate}
          />
        )}
        {activeSubTab === 'api' && (
          <CompanyApiConfigTab companyId={company.id} companyName={company.company_name} />
        )}
        {activeSubTab === 'logs' && (
          <CompanyLogsTab companyId={company.id} companyName={company.company_name} />
        )}
      </div>
    </div>
  )
}
