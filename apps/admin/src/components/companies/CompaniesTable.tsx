"use client"

import React from 'react'
import { ArrowUpDown, Edit2, CreditCard } from 'lucide-react'
import CompanyInlineTabPanel from './CompanyInlineTabPanel'

interface CompaniesTableProps {
  sortedCompanies: any[]
  allUsers: any[]
  isLoading: boolean
  expandedId: string | null
  setExpandedId: (v: string | null) => void
  sortField: string
  sortDirection: "asc" | "desc"
  handleSort: (field: string) => void
  handleOpenAdjustModal: (company: any, e: React.MouseEvent) => void
  handleEditCompanyName: (e: React.MouseEvent, company: any) => void
  handleGrantAiTokens?: (company: any) => void
  formatDate: (timestamp: any) => string
  handleCancel: (uid: string, company: string) => void
  openExtendModal: (uid: string) => void
  isProcessing: boolean
}

export default function CompaniesTable({
  sortedCompanies,
  allUsers,
  isLoading,
  expandedId,
  setExpandedId,
  handleSort,
  handleOpenAdjustModal,
  handleEditCompanyName,
  formatDate,
  handleCancel,
  openExtendModal,
  isProcessing
}: CompaniesTableProps) {
  return (
    <div className="bg-white dark:bg-neutral-900 rounded-xl shadow-sm border border-gray-100 dark:border-neutral-800 overflow-hidden">
      <div className="overflow-x-auto h-[600px]">
        <table className="min-w-full divide-y divide-gray-200 dark:divide-neutral-800">
          <thead className="bg-gray-50 dark:bg-neutral-800/50 sticky top-0 z-10 text-xs text-gray-500 uppercase font-medium">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider cursor-pointer hover:bg-gray-100 dark:hover:bg-neutral-700/50" onClick={() => handleSort('company_name')}>
                <div className="flex items-center gap-1">기업 정보 <ArrowUpDown className="w-3 h-3 opacity-50" /></div>
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider cursor-pointer hover:bg-gray-100 dark:hover:bg-neutral-700/50" onClick={() => handleSort('master_email')}>
                <div className="flex items-center gap-1">대표자 계정 <ArrowUpDown className="w-3 h-3 opacity-50" /></div>
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider cursor-pointer hover:bg-gray-100 dark:hover:bg-neutral-700/50" onClick={() => handleSort('created_at')}>
                <div className="flex items-center gap-1">생성일 <ArrowUpDown className="w-3 h-3 opacity-50" /></div>
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider cursor-pointer hover:bg-gray-100 dark:hover:bg-neutral-700/50" onClick={() => handleSort('planType')}>
                <div className="flex items-center gap-1">요금제 한도 <ArrowUpDown className="w-3 h-3 opacity-50" /></div>
              </th>
              <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">제어</th>
            </tr>
          </thead>
          <tbody className="bg-white dark:bg-neutral-900 divide-y divide-gray-200 dark:divide-neutral-800">
            {isLoading ? (
              <tr>
                <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                  데이터 불러오는 중...
                </td>
              </tr>
            ) : sortedCompanies.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                  가입된 기업 정보가 없습니다.
                </td>
              </tr>
            ) : (
              sortedCompanies.map((company) => {
                const masterUser = allUsers.find(u => u.uid === company.master_uid)
                const isExpanded = expandedId === company.id
                const companyMembers = allUsers.filter(u => u.company_code === company.id)

                const planBadgeColor = company.subscriptionStatus === 'ACTIVE' 
                  ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400' 
                  : 'bg-gray-100 text-gray-800 dark:bg-neutral-800 dark:text-gray-400'

                const planLabel = company.planType === 'COMPANY_15' || company.planType === 'COMPANY_UNLIMITED' 
                  ? '프리미엄' 
                  : company.planType === 'COMPANY_10' 
                    ? '프로' 
                    : company.planType === 'COMPANY_5' 
                      ? '베이직' 
                      : '무료'

                // Expiration logic
                let badgeClass = "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                let badgeText = "정상 이용 중"
                let expireText = company.subscription_end_date ? formatDate(company.subscription_end_date) : "미정"
                
                if (company.subscriptionStatus === 'EXPIRED') {
                  badgeClass = "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"
                  badgeText = "만료됨 / 해지됨"
                } else if (company.subscription_end_date) {
                  const now = new Date()
                  const exp = company.subscription_end_date.toDate ? company.subscription_end_date.toDate() : new Date(company.subscription_end_date.seconds ? company.subscription_end_date.seconds * 1000 : company.subscription_end_date)
                  const diff = exp.getTime() - now.getTime()
                  const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000
                  if (diff <= 0) {
                    badgeClass = "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"
                    badgeText = "만료됨"
                  } else if (diff <= THREE_DAYS_MS) {
                    badgeClass = "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400"
                    badgeText = "만료 임박"
                    expireText = `${Math.ceil(diff / (1000 * 60 * 60 * 24))}일 남음`
                  }
                }

                return (
                  <React.Fragment key={company.id}>
                    <tr 
                      className={`hover:bg-neutral-50 dark:hover:bg-neutral-850 cursor-pointer transition-colors ${isExpanded ? 'bg-indigo-50/20 dark:bg-indigo-900/10' : ''}`}
                      onClick={() => setExpandedId(isExpanded ? null : company.id)}
                    >
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <span className="font-bold text-gray-900 dark:text-white text-sm">{company.company_name}</span>
                          <button onClick={(e) => handleEditCompanyName(e, company)} className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded transition-colors text-neutral-400 hover:text-neutral-600">
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="text-xs text-neutral-500 font-mono mt-0.5">{company.id}</div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="text-sm text-neutral-800 dark:text-neutral-300">{company.master_email || masterUser?.email || '-'}</div>
                        <div className="text-xs text-neutral-500 font-medium">{masterUser?.user_name || '-'}</div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex flex-col items-start gap-1">
                          <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${badgeClass}`}>
                            {badgeText}
                          </span>
                          <div className="text-sm text-neutral-900 dark:text-white font-medium">
                            만료: {expireText}
                          </div>
                          <div className="text-xs text-neutral-400 mt-0.5">
                            생성: {formatDate(company.created_at)}
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <span className={`text-xs px-2 py-0.5 rounded-full font-bold ${planBadgeColor}`}>{planLabel}</span>
                          <span className="text-xs text-neutral-500 font-bold">인원한도 {company.maxUsers || company.maxStaff || company.staffLimit || 5}명</span>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-right" onClick={(e) => e.stopPropagation()}>
                        <button 
                          onClick={(e) => handleOpenAdjustModal(company, e)}
                          className="px-3 py-1.5 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-855 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-300 font-bold rounded-lg text-xs flex items-center gap-1.5 transition-colors ml-auto shadow-sm"
                        >
                          <CreditCard className="w-3.5 h-3.5" /> 요금조정
                        </button>
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr>
                        <td colSpan={5} className="bg-[#F8F9FB] dark:bg-[#090A0F] px-6 py-5 border-b border-neutral-200 dark:border-neutral-800 shadow-inner">
                          <CompanyInlineTabPanel
                            company={company}
                            companyMembers={companyMembers}
                            masterUser={masterUser}
                            handleOpenAdjustModal={handleOpenAdjustModal}
                            handleCancel={handleCancel}
                            openExtendModal={openExtendModal}
                            isProcessing={isProcessing}
                            formatDate={formatDate}
                          />
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                )
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
