"use client"

import React, { useState } from 'react'
import { AlertTriangle, CheckCircle2, X, ShieldAlert, KeyRound } from 'lucide-react'
import { ParsedBillOfLading } from '@/lib/scm/docOcr'
import { db, auth } from '@/lib/firebase'
import { doc, setDoc, collection } from 'firebase/firestore'

interface OcrDiscrepancyModalProps {
  isOpen: boolean
  onClose: () => void
  ocrResult: ParsedBillOfLading | null
  onOverrideApprove: (reason: string) => void
}

export default function OcrDiscrepancyModal({
  isOpen,
  onClose,
  ocrResult,
  onOverrideApprove
}: OcrDiscrepancyModalProps) {
  const [overrideReason, setOverrideReason] = useState('')
  const [approving, setApproving] = useState(false)

  if (!isOpen || !ocrResult) return null

  const hasWarnings = ocrResult.warnings && ocrResult.warnings.length > 0

  const handleApprove = async () => {
    if (hasWarnings && !overrideReason.trim()) {
      alert('L/C 수량/조건 불일치 경고가 존재합니다. 책임자 예외 승인 사유를 입력하세요.')
      return
    }
    setApproving(true)
    try {
      // Companies/{companyCode}/TradeOcrLogs 감사 로그 영구 적재
      const logRef = doc(collection(db, "Companies", "COBIL_MAIN", "TradeOcrLogs"))
      await setDoc(logRef, {
        bl_number: ocrResult.bl_number || '',
        shipper_name: ocrResult.shipper_name || '',
        confidence_score: ocrResult.confidence_score || 0,
        warnings: ocrResult.warnings || [],
        has_warnings: hasWarnings,
        override_reason: overrideReason.trim(),
        approved_by: auth.currentUser?.email || 'operator',
        created_at: new Date().toISOString()
      })
    } catch (logErr) {
      console.error("[TradeOcrLogs Audit Log Error]", logErr)
    }
    onOverrideApprove(overrideReason.trim())
    setApproving(false)
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 max-w-lg w-full shadow-2xl space-y-4 relative text-xs">
        <button onClick={onClose} className="absolute top-4 right-4 text-neutral-400 hover:text-neutral-600">
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3">
          <div className={`p-3 rounded-xl ${hasWarnings ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-600' : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600'}`}>
            {hasWarnings ? <AlertTriangle className="w-6 h-6 animate-pulse" /> : <CheckCircle2 className="w-6 h-6" />}
          </div>
          <div>
            <h3 className="font-extrabold text-sm text-neutral-900 dark:text-white">
              B/L 무역 서류 OCR 검증 결과 {hasWarnings ? '(경고 감지)' : '(정상)'}
            </h3>
            <p className="text-neutral-500 text-[11px]">B/L #: {ocrResult.bl_number || '미인식'}</p>
          </div>
        </div>

        {/* warnings 리스트 시각화 */}
        {hasWarnings ? (
          <div className="p-3.5 bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 rounded-xl space-y-2 text-rose-900 dark:text-rose-200">
            <span className="font-bold flex items-center gap-1.5 text-xs text-rose-700 dark:text-rose-400">
              <ShieldAlert className="w-4 h-4" /> 포착된 불일치 경고 리스트 ({ocrResult.warnings.length}건)
            </span>
            <ul className="list-disc list-inside space-y-1 text-[11px] font-medium">
              {ocrResult.warnings.map((w, idx) => (
                <li key={idx}>{w}</li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 rounded-xl font-bold">
            모든 신용장(L/C) 조건 및 OCR 인식 신뢰도가 정상 기준을 통과했습니다.
          </div>
        )}

        {/* Human-in-the-loop 강제 승인 사유 입력란 */}
        {hasWarnings && (
          <div className="space-y-1.5 pt-1">
            <label className="font-bold text-neutral-700 dark:text-neutral-300 flex items-center gap-1">
              <KeyRound className="w-3.5 h-3.5 text-indigo-500" /> 책임자 강제 승인 사유 작성 (Human-in-the-loop)
            </label>
            <textarea
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              placeholder="예: 바이어와의 서면 특약에 따른 중량 허용 범위 승인 처리"
              className="w-full p-2.5 bg-neutral-50 dark:bg-black border rounded-xl text-neutral-900 dark:text-white text-xs h-20 resize-none"
            />
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onClose} className="px-4 py-2 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl">
            취소
          </button>
          <button
            onClick={handleApprove}
            disabled={approving}
            className={`px-4 py-2 font-bold text-white rounded-xl transition ${hasWarnings ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'}`}
          >
            {hasWarnings ? '책임자 예외 강제 입고 승인' : '입고 승인'}
          </button>
        </div>
      </div>
    </div>
  )
}
