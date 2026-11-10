"use client"

import React from "react"
import { Eye, Check, Clock } from "lucide-react"
import { PurchaseOrder } from "@/hooks/usePurchaseOrders"
import { RankWeight, type RankType } from "@/constants/rankWeight"
import { useLanguage } from "@/contexts/LanguageContext"
import { isHqBranch } from "@/lib/branch/isHqBranch"

interface PurchaseOrderRowProps {
  po: PurchaseOrder
  appUser: any
  processing: Record<string, boolean>
  handleActionClick: (po: PurchaseOrder, action: 'approve' | 'reserve') => Promise<void>
  handleViewDetails: (po: PurchaseOrder) => void
  onReserve?: (po: PurchaseOrder) => Promise<boolean>
}

export default function PurchaseOrderRow({
  po,
  appUser,
  processing,
  handleActionClick,
  handleViewDetails,
  onReserve,
}: PurchaseOrderRowProps) {
  const { t, formatCurrency } = useLanguage()

  const renderPaymentBadge = () => {
    if (po.payment_status !== 'PAID') return null;
    return (
      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
        {t('지급 완료')}
      </span>
    );
  };

  const renderStatusBadge = () => {
    const status = po.status as string;
    let mainBadge = null;

    if (status === 'COMPLETED' && po.closed_reason) {
      mainBadge = (
        <span className="px-2.5 py-1 rounded-full text-xs font-extrabold bg-purple-100 text-purple-700 dark:bg-purple-950/30 dark:text-purple-400">
          {t('잔량 마감')}
        </span>
      );
    } else if (status === 'COMPLETED' || status === 'RECEIVED') {
      mainBadge = (
        <span className="px-2.5 py-1 rounded-full text-xs font-extrabold bg-green-100 text-green-700 dark:bg-green-950/30 dark:text-green-400">
          {t('입고 완료')}
        </span>
      );
    } else if (status === 'PENDING_INBOUND') {
      mainBadge = (
        <span className="px-2.5 py-1 rounded-full text-xs font-extrabold bg-blue-100 text-blue-700 dark:bg-blue-950/30 dark:text-blue-400">
          {t('부분 입고')}
        </span>
      );
    } else if (status === 'APPROVED' || status === 'ISSUED') {
      const isProxyFinal = po.approval_line && po.approval_line.length > 0 && po.approval_line[po.approval_line.length - 1]?.status === 'SKIPPED';
      const finalApprover = po.approval_line && po.approval_line[po.approval_line.length - 1]?.actual_approver_name;
      mainBadge = (
        <div className="flex flex-col items-center gap-1">
          <span className="px-2.5 py-1 rounded-full text-xs font-extrabold bg-amber-100 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400">
            {t('최종 결재 완료 (입고 대기)')}
          </span>
          {isProxyFinal && <span className="text-[10px] text-red-500 font-bold">{finalApprover} {t('직권 결재')}</span>}
        </div>
      );
    } else if (status === 'PENDING_APPROVAL' || status === 'PENDING' || status === 'DRAFT') {
      const currentStep = po.approval_line && po.approval_line[po.current_step_index];
      if (!currentStep) return <span className="px-2.5 py-1 rounded-full text-xs font-extrabold bg-blue-100 text-blue-700 dark:bg-blue-950/30 dark:text-blue-400">{t('결재 대기 중')}</span>;

      const isMyTurn = currentStep.uid === appUser?.uid;
      mainBadge = (
        <div className="flex flex-col items-center gap-1">
          <span className={`px-2.5 py-1 rounded-full text-xs font-extrabold ${isMyTurn ? 'bg-red-100 text-red-700 border border-red-200' : 'bg-blue-100 text-blue-700 dark:bg-blue-950/30 dark:text-blue-400'}`}>
            {isMyTurn ? "🔴 내 결재 대기 중" : `🔵 ${po.current_step_index + 1}차 ${currentStep.name} ${currentStep.rank} 대기`}
          </span>
        </div>
      );
    } else if (status === 'CANCELLED') {
      mainBadge = <span className="px-2.5 py-1 rounded-full text-xs font-extrabold bg-neutral-100 text-neutral-700">{t('취소됨')}</span>;
    } else {
      mainBadge = <span className="px-2.5 py-1 rounded-full text-xs font-extrabold bg-neutral-100 text-neutral-700">{status || t('알 수 없음')}</span>;
    }

    return (
      <div className="flex flex-col items-center gap-1">
        {mainBadge}
        {renderPaymentBadge()}
      </div>
    );
  };

  const renderActionButtons = () => {
    const status = po.status as string
    if ((status !== 'PENDING_APPROVAL' && status !== 'PENDING' && status !== 'DRAFT') || !appUser) return null
    if (po.created_by === appUser.uid) return <span className="text-[10px] text-neutral-400">{t('본인 기안')}</span>

    const currentStep = po.approval_line && po.approval_line[po.current_step_index]
    const isMyTurn = currentStep?.uid === appUser.uid

    const myFutureStep = po.approval_line && po.approval_line.find((s, idx) => idx > po.current_step_index && s.uid === appUser.uid && s.status === 'PENDING')
    const hasReserved = myFutureStep?.is_auto_approved

    const userRank = (appUser.rank as RankType) || '사원'
    const userBranch = appUser.branch_id || appUser.branch || ''
    const poBranch = (po as any).branch_id || po.branch || ''
    const isUserHQ = isHqBranch(userBranch)
    const isPoHQ = isHqBranch(poBranch) || !poBranch
    const isSameBranch = (userBranch && userBranch === poBranch) || (isUserHQ && isPoHQ)
    const isBranchManager = (userRank === '지점장' || (isSameBranch && (RankWeight[userRank] ?? 10) >= 80)) && isSameBranch

    const isMasterOrCEO = appUser.role === 'master' || userRank === '대표' || (RankWeight[userRank] ?? 10) >= 100
    const isHQDirectorOrAbove = isUserHQ && (userRank === '이사' || userRank === '대표' || (RankWeight[userRank] ?? 10) >= 90)
    const isHQAdmin = isMasterOrCEO || isHQDirectorOrAbove

    const hoursPending = po.pending_since ? (Date.now() - new Date(po.pending_since).getTime()) / 3600000 : 0
    const isSubsequentApprover = !!myFutureStep
    const canProxy = !isMyTurn && isSubsequentApprover && isSameBranch && (hoursPending >= 24)

    return (
      <div className="flex gap-1 justify-end flex-wrap">
        {isMyTurn && (
          <button onClick={() => handleActionClick(po, 'approve')} disabled={processing[po.id]} className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold px-3 py-1.5 rounded-xl text-xs flex items-center gap-1">
            <Check className="w-3.5 h-3.5" /> {t('승인')}
          </button>
        )}
        
        {myFutureStep && !hasReserved && onReserve && (
          <button onClick={() => handleActionClick(po, 'reserve')} disabled={processing[po.id]} className="bg-emerald-100 hover:bg-emerald-200 text-emerald-800 disabled:opacity-50 font-bold px-3 py-1.5 rounded-xl text-xs flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" /> {t('결재 예약')}
          </button>
        )}
        
        {myFutureStep && hasReserved && (
          <span className="bg-emerald-600 text-white font-bold px-3 py-1.5 rounded-xl text-xs flex items-center gap-1 cursor-default opacity-80">
            {t('🟢 예약됨')}
          </span>
        )}

        {(isBranchManager || isHQAdmin || canProxy) && !isMyTurn && (
          <button onClick={() => handleActionClick(po, 'approve')} disabled={processing[po.id]} className="bg-amber-400 hover:bg-amber-500 text-amber-950 disabled:opacity-50 font-bold px-3 py-1.5 rounded-xl text-xs flex items-center gap-1">
            {t('🟡 대리/직권 결재')}
          </button>
        )}
      </div>
    )
  }

  return (
    <tr className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/20 transition-colors">
      <td className="p-4 pl-6 font-mono font-bold text-neutral-900 dark:text-white">{po.po_number}</td>
      <td className="p-4">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="font-bold text-neutral-800 dark:text-neutral-200">{po.supplier_name}</span>
          {(po as any).sqm_flag && (
            <span
              title={(po as any).sqm_reason || undefined}
              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                (po as any).sqm_policy === 'APPROVAL'
                  ? 'bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-400 border border-red-200 dark:border-red-800'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
              }`}
            >
              {(po as any).sqm_policy === 'APPROVAL'
                ? (t('scm.sqmNeedsHq') || '품질 경고 · 본사 승인')
                : (t('scm.sqmWarn') || '품질 경고')}
            </span>
          )}
        </div>
        <div className="text-[10px] text-neutral-400">{t('기안자 UID:')}{po.created_by.substring(0, 6)}</div>
      </td>
      <td className="p-4 text-right font-black text-blue-600 dark:text-blue-400 font-mono">
        {formatCurrency(po.total_amount)}
      </td>
      <td className="p-4 text-center">
        {renderStatusBadge()}
      </td>
      <td className="p-4 pr-6 text-right flex justify-end gap-2 items-center">
        <button onClick={() => handleViewDetails(po)} className="p-2 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors inline-flex items-center gap-1 font-semibold text-xs">
          <Eye className="w-4 h-4" /> {t('보기')}
        </button>
        {renderActionButtons()}
      </td>
    </tr>
  )
}
