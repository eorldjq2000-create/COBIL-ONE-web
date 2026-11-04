"use client"

import React, { useState, useEffect } from 'react'
import { CreditCard, CalendarPlus, Ban, Zap, FileText } from 'lucide-react'
import { useCompanyTokenActions } from '@/hooks/useCompanyTokenActions'

interface CompanySubscriptionTabProps {
  company: any
  handleOpenAdjustModal: (company: any, e: React.MouseEvent) => void
  handleCancel: (uid: string, company: string) => void
  openExtendModal: (uid: string) => void
  isProcessing: boolean
  formatDate: (timestamp: any) => string
}

export default function CompanySubscriptionTab({
  company,
  handleOpenAdjustModal,
  handleCancel,
  openExtendModal,
  isProcessing,
  formatDate
}: CompanySubscriptionTabProps) {
  const { isSuperAdmin, handleSetTokenContractMode } = useCompanyTokenActions()
  const [isContractMode, setIsContractMode] = useState(company.token_contract_mode === 'INVOICED')
  const [contractNote, setContractNote] = useState(company.token_contract_note || '')
  const [isUpdatingMode, setIsUpdatingMode] = useState(false)

  useEffect(() => {
    setIsContractMode(company.token_contract_mode === 'INVOICED')
    setContractNote(company.token_contract_note || '')
  }, [company.token_contract_mode, company.token_contract_note])

  const onToggleMode = async () => {
    if (!isSuperAdmin) return
    const nextMode = isContractMode ? 'STANDARD' : 'INVOICED'
    setIsUpdatingMode(true)
    try {
      await handleSetTokenContractMode(company, nextMode, contractNote)
      setIsContractMode(nextMode === 'INVOICED')
    } catch {
      // Error handled in hook toast
    } finally {
      setIsUpdatingMode(false)
    }
  }

  const onSaveNote = async () => {
    if (!isSuperAdmin) return
    setIsUpdatingMode(true)
    try {
      await handleSetTokenContractMode(company, isContractMode ? 'INVOICED' : 'STANDARD', contractNote)
    } catch {
      // Error handled in hook toast
    } finally {
      setIsUpdatingMode(false)
    }
  }

  const planLabel = company.planType === 'COMPANY_15' || company.planType === 'COMPANY_UNLIMITED' 
    ? '프리미엄' 
    : company.planType === 'COMPANY_10' 
      ? '프로' 
      : company.planType === 'COMPANY_5' 
        ? '베이직' 
        : '무료'

  return (
    <div className="space-y-4 text-xs animate-in fade-in duration-200">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* 구독 현황 카드 */}
        <div className="bg-white dark:bg-neutral-900 p-4 rounded-xl border border-neutral-200/70 dark:border-neutral-800 space-y-2">
          <h5 className="font-bold text-neutral-800 dark:text-neutral-200 flex items-center gap-1.5">
            <CreditCard className="w-4 h-4 text-blue-500" /> 이용 요금제 & SLA 크레딧
          </h5>
          <div className="space-y-1.5 text-neutral-600 dark:text-neutral-400">
            <div><span className="font-medium">현재 플랜:</span> <span className="font-bold text-blue-600 dark:text-blue-400">{planLabel}</span> (인원한도 {company.maxUsers || company.maxStaff || 5}명)</div>
            <div><span className="font-medium">구독 상태:</span> {company.subscriptionStatus === 'ACTIVE' ? <span className="text-emerald-600 font-bold">정상 이용 중</span> : <span className="text-amber-500 font-bold">무체험 / 기본</span>}</div>
            <div><span className="font-medium">이용 만료일:</span> <span className="font-bold">{company.subscription_end_date ? formatDate(company.subscription_end_date) : "무제한/미정"}</span></div>
            <div className="flex items-center justify-between pt-1">
              <div><span className="font-medium">보유 크레딧:</span> <span className="font-bold text-indigo-600 dark:text-indigo-400">{(company.serviceCredits || 0).toLocaleString()}원</span></div>
              <button
                onClick={(e) => handleOpenAdjustModal(company, e)}
                className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg transition shadow-xs"
              >
                + 크레딧 조정
              </button>
            </div>
          </div>
        </div>

        {/* 어드민 수동 제어 버튼 그룹 */}
        <div className="bg-white dark:bg-neutral-900 p-4 rounded-xl border border-neutral-200/70 dark:border-neutral-800 space-y-2 flex flex-col justify-between">
          <h5 className="font-bold text-neutral-800 dark:text-neutral-200 flex items-center gap-1.5">
            <Zap className="w-4 h-4 text-amber-500" /> 수동 기한 연장 & 결제 제어
          </h5>
          <div className="flex flex-col gap-2 pt-2">
            <button
              onClick={() => openExtendModal(company.master_uid || company.id)}
              disabled={isProcessing}
              className="w-full py-2 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 font-bold rounded-lg transition flex items-center justify-center gap-1.5"
            >
              <CalendarPlus className="w-3.5 h-3.5" /> 이용 기한 수동 연장 (7일/30일/90일)
            </button>
            <button
              onClick={() => handleCancel(company.master_uid || company.id, company.company_name)}
              disabled={isProcessing}
              className="w-full py-2 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 font-bold rounded-lg transition flex items-center justify-center gap-1.5"
            >
              <Ban className="w-3.5 h-3.5" /> 정기결제 해지 (PENDING_CANCEL)
            </button>
          </div>
        </div>

        {/* 토큰 기업 계약 모드 카드 (A1b) */}
        <div className="bg-white dark:bg-neutral-900 p-4 rounded-xl border border-neutral-200/70 dark:border-neutral-800 space-y-3 md:col-span-2">
          <div className="flex items-center justify-between">
            <h5 className="font-bold text-neutral-800 dark:text-neutral-200 flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-purple-500" /> 기업계약(세금계산서) 모드
              {!isSuperAdmin && (
                <span className="text-[10px] text-amber-600 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded border border-amber-200 dark:border-amber-900 font-normal">
                  최고관리자 전용
                </span>
              )}
            </h5>
            <label className={`relative inline-flex items-center ${isSuperAdmin ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'}`}>
              <input
                type="checkbox"
                checked={isContractMode}
                onChange={onToggleMode}
                disabled={!isSuperAdmin || isUpdatingMode}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-neutral-200 peer-focus:outline-none rounded-full peer dark:bg-neutral-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all dark:border-neutral-600 peer-checked:bg-purple-600"></div>
              <span className="ml-2 text-xs font-medium text-neutral-700 dark:text-neutral-300">
                {isContractMode ? '기업계약(세금계산서)' : '일반(STANDARD)'}
              </span>
            </label>
          </div>
          <div className="text-neutral-500 dark:text-neutral-400 text-[11px] leading-relaxed">
            기업계약(INVOICED) 모드가 켜지면 토큰 자동 만료 및 환불이 계약서 우선으로 처리되며, 계약 토큰(CONTRACT) 수동 지급이 가능합니다.
          </div>
          <div className="flex items-center gap-2 pt-1">
            <input
              type="text"
              value={contractNote}
              onChange={(e) => setContractNote(e.target.value)}
              placeholder="계약 번호 또는 메모 입력 (최대 200자)"
              disabled={!isSuperAdmin || isUpdatingMode}
              className="flex-1 px-3 py-1.5 border border-neutral-200 dark:border-neutral-700 rounded-lg text-xs bg-neutral-50 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 focus:outline-none focus:ring-1 focus:ring-purple-500 disabled:opacity-60"
            />
            <button
              onClick={onSaveNote}
              disabled={!isSuperAdmin || isUpdatingMode}
              className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-900 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-white rounded-lg text-xs font-medium transition disabled:opacity-50"
            >
              메모 저장
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
