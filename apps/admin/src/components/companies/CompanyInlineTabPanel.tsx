"use client"

import React, { useState } from 'react'
import { LayoutDashboard, Users, CreditCard, KeyRound, History } from 'lucide-react'
import CompanyInfoTab from './CompanyInfoTab'
import CompanySubscriptionTab from './CompanySubscriptionTab'
import CompanyApiConfigTab from './CompanyApiConfigTab'
import CompanyAiPolicyCard from './CompanyAiPolicyCard'
import CompanyImpersonationCard from './CompanyImpersonationCard'
import DemoCompanyManagerCard from './DemoCompanyManagerCard'
import CompanyLogsTab from './CompanyLogsTab'
import CompanyOverviewTab from './overview/CompanyOverviewTab'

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
  const [activeSubTab, setActiveSubTab] = useState<'overview' | 'info' | 'subscription' | 'api' | 'logs'>('overview')

  const TABS = [
    { id: 'overview', label: '360 개요', icon: LayoutDashboard },
    { id: 'info', label: '기업 기본정보 & 사원', icon: Users },
    { id: 'subscription', label: '구독 & 크레딧 제어', icon: CreditCard },
    { id: 'api', label: 'API 연동 & 온오프', icon: KeyRound },
    { id: 'logs', label: '관리자 감사 로그', icon: History },
  ]

  return (
    <div className="space-y-4">
      {/* 5대 가로 인라인 탭 바 */}
      <div className="flex border-b border-neutral-200 dark:border-neutral-800 gap-2 pb-1 overflow-x-auto">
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
              className={`flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-t-xl transition-all border-b-2 shrink-0 ${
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
        {activeSubTab === 'overview' && (
          <CompanyOverviewTab
            companyId={company.id}
            company={company}
            onSwitchTab={(tabId) => setActiveSubTab(tabId)}
          />
        )}
        {activeSubTab === 'info' && (
          <div className="space-y-4">
            <DemoCompanyManagerCard
              company_code={company.id}
              companyName={company.company_name}
              isDemoMode={company.isDemoMode}
              demoExpiresAt={company.demo_expires_at}
            />
            <CompanyInfoTab company={company} companyMembers={companyMembers} masterUser={masterUser} />
          </div>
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
          <div className="space-y-4">
            <CompanyApiConfigTab companyId={company.id} companyName={company.company_name} />
            <CompanyAiPolicyCard company_code={company.id} />
          </div>
        )}
        {activeSubTab === 'logs' && (
          <div className="space-y-4">
            <CompanyImpersonationCard company_code={company.id} />
            <CompanyLogsTab companyId={company.id} companyName={company.company_name} />
          </div>
        )}
      </div>
    </div>
  )
}
