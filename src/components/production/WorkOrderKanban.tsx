"use client";

import React, { useState } from 'react'
import { AlertTriangle, CheckCircle, Clock, ShieldCheck, Lock } from 'lucide-react'
import toast from 'react-hot-toast'
import { useLanguage } from "@/contexts/LanguageContext";

interface WorkOrderKanbanProps {
  workOrders: any[]
  loading: boolean
  onMoveOrder: (orderId: string, targetStatus: string, pin: string, managerId?: string) => Promise<boolean>
}

export default function WorkOrderKanban({ workOrders, loading, onMoveOrder }: WorkOrderKanbanProps) {
    const { t } = useLanguage();
  const [selectedOrder, setSelectedOrder] = useState<any>(null)
  const [targetStatus, setTargetStatus] = useState<string>('')
  const [showPinModal, setShowPinModal] = useState(false)
  
  const [workerPin, setWorkerPin] = useState('')
  const [managerId, setManagerId] = useState('')
  const [managerPin, setManagerPin] = useState('')

  if (loading) return <div className="p-8 text-center text-gray-500 animate-pulse">{t('칸반 데이터를 불러오는 중입니다...')}</div>

  const columns = [
    { id: 'PENDING', title: '대기 (Pending)', icon: Clock, color: 'border-l-4 border-gray-400' },
    { id: 'PROCESSING', title: '진행중 (Processing)', icon: RefreshIcon, color: 'border-l-4 border-blue-500' },
    { id: 'PROCESSING_COMMITTED', title: '완료/긴급 (Committed)', icon: CheckCircle, color: 'border-l-4 border-emerald-500' }
  ]

  const handleCardClick = (order: any, nextStatus: string) => {
    setSelectedOrder(order)
    setTargetStatus(nextStatus)
    setShowPinModal(true)
    setWorkerPin('')
    setManagerId('')
    setManagerPin('')
  }

  const handleConfirmMove = async () => {
    if (!workerPin) return toast.error("작업자 PIN을 입력하세요.")
    if (targetStatus === 'PROCESSING_COMMITTED' && (!managerId || !managerPin)) {
      return toast.error("완료 처리는 관리자의 이중 서명(Dual Signature)이 필수입니다.")
    }

    const success = await onMoveOrder(
      selectedOrder.id, 
      targetStatus, 
      workerPin, // 백엔드에서 단방향 해시로 암호화 대조됨
      targetStatus === 'PROCESSING_COMMITTED' ? managerId : undefined
    )

    if (success) {
      setShowPinModal(false)
    }
  }

  return (
    <div className="flex gap-4 overflow-x-auto pb-4">
      {columns.map(col => {
        const colOrders = workOrders.filter(o => o.status === col.id)
        return (
          <div key={col.id} className="flex-1 min-w-[300px] bg-gray-50 dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 p-4">
            <h3 className="font-bold text-gray-800 dark:text-gray-100 mb-4 flex items-center gap-2">
              <col.icon className="w-5 h-5" />
              {col.title} ({colOrders.length})
            </h3>
            
            <div className="space-y-3">
              {colOrders.map(order => (
                <div key={order.id} className={`bg-white dark:bg-neutral-950 p-4 rounded-lg shadow-sm border border-gray-100 dark:border-neutral-800 ${col.color}`}>
                  <div className="flex justify-between items-start mb-2">
                    <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/30 px-2 py-1 rounded">
                      {order.id}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-gray-900 dark:text-white mb-3">
                    {t('지시 수량:')}{order.quantity || 0} EA
                  </p>
                  
                  {col.id === 'PENDING' && (
                    <button onClick={() => handleCardClick(order, 'PROCESSING')} className="w-full py-1.5 text-xs font-semibold bg-blue-50 text-blue-600 hover:bg-blue-100 rounded">
                      {t('진행 시작하기')}</button>
                  )}
                  {col.id === 'PROCESSING' && (
                    <button onClick={() => handleCardClick(order, 'PROCESSING_COMMITTED')} className="w-full py-1.5 text-xs font-semibold bg-emerald-50 text-emerald-600 hover:bg-emerald-100 rounded flex justify-center items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" /> {t('이중 서명 완료처리')}</button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )
      })}

      {showPinModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-neutral-900 rounded-xl p-6 w-full max-w-sm border border-gray-200 dark:border-neutral-800 shadow-xl">
            <div className="flex items-center gap-3 mb-4 text-gray-900 dark:text-white">
              <Lock className="w-6 h-6 text-indigo-500" />
              <h2 className="text-lg font-bold">{t('보안 인증 (수동 WORM 정책)')}</h2>
            </div>
            <p className="text-sm text-gray-500 mb-6">
              {t('상태를')}<span className="font-bold text-indigo-500">{targetStatus}</span>{t('(으)로 이동합니다. 낙관적 업데이트를 지양하고 실제 서버 승인 후 이동됩니다.')}</p>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">{t('작업자 PIN')}</label>
                <input type="password" value={workerPin} onChange={e => setWorkerPin(e.target.value)} className="w-full p-2 border border-gray-300 dark:border-neutral-700 rounded bg-gray-50 dark:bg-neutral-950 text-black dark:text-white" />
              </div>

              {targetStatus === 'PROCESSING_COMMITTED' && (
                <div className="p-4 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-900 rounded-lg space-y-3">
                  <h4 className="text-xs font-bold text-amber-700 dark:text-amber-500 flex items-center gap-1">
                    <AlertTriangle className="w-4 h-4" /> {t('관리자 이중 서명 필요')}</h4>
                  <div>
                    <label className="block text-xs text-amber-900 dark:text-amber-600 mb-1">{t('관리자 ID')}</label>
                    <input type="text" value={managerId} onChange={e => setManagerId(e.target.value)} className="w-full p-2 border border-amber-200 dark:border-amber-900/50 rounded bg-white dark:bg-neutral-950 text-black dark:text-white" />
                  </div>
                  <div>
                    <label className="block text-xs text-amber-900 dark:text-amber-600 mb-1">{t('관리자 PIN')}</label>
                    <input type="password" value={managerPin} onChange={e => setManagerPin(e.target.value)} className="w-full p-2 border border-amber-200 dark:border-amber-900/50 rounded bg-white dark:bg-neutral-950 text-black dark:text-white" />
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 mt-6">
              <button onClick={() => setShowPinModal(false)} className="px-4 py-2 text-sm text-gray-500 hover:text-gray-700">{t('취소')}</button>
              <button onClick={handleConfirmMove} className="px-4 py-2 text-sm bg-indigo-600 text-white rounded hover:bg-indigo-700 font-semibold shadow-sm">
                {t('서명 및 이동')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function RefreshIcon(props: any) {
  return (
    <svg {...props} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/>
      <path d="M3 3v5h5"/>
    </svg>
  )
}
