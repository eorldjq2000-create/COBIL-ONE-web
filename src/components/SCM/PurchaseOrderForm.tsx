"use client";

import React, { useState, useEffect, useMemo } from "react"
import { Client, POItem, ApprovalStep } from "@/hooks/usePurchaseOrders"
import { Trash2, X, Plus } from "lucide-react"
import { db } from "@/lib/firebase"
import { collection, query, where, getDocs } from "firebase/firestore"
import { useAuth, RankWeight } from "@/contexts/AuthContext"
import { useLanguage } from "@/contexts/LanguageContext";
import { CreditRiskAlarmBanner } from "@/components/finance/CreditRiskAlarmBanner";
import { evaluateSupplierCreditRisk } from "@/lib/scm/supplierCreditGuard";

interface PurchaseOrderFormProps {
  suppliers: Client[]
  onCreate: (supplierId: string, requestDate: string, memo: string, items: POItem[], approvalLine: ApprovalStep[]) => Promise<boolean>
  onClose: () => void
}

export default function PurchaseOrderForm({ suppliers, onCreate, onClose }: PurchaseOrderFormProps) {
  const { t, formatCurrency, lang } = useLanguage();
  const { appUser } = { appUser: null, ...useAuth() }
  const [selectedSupplierId, setSelectedSupplierId] = useState("")
  const [requestDate, setRequestDate] = useState("")
  const [memo, setMemo] = useState("")
  const [items, setItems] = useState<POItem[]>([{ item_name: "", sku_code: "", qty: 1, unit_price: 0 }])
  const [submitting, setSubmitting] = useState(false)
  
  // Approval line state
  const [availableStaff, setAvailableStaff] = useState<any[]>([])
  const [selectedApproverIds, setSelectedApproverIds] = useState<string[]>([])

  const totalAmount = items.reduce((sum, item) => sum + (item.qty * item.unit_price), 0)

  const [liveNtsResult, setLiveNtsResult] = useState<any>(null);

  // 부실/휴폐업 거래처 실시간 위험 감지
  const localCreditResult = useMemo(() => {
    if (!selectedSupplierId) return null;
    const selected = suppliers.find(s => s.id === selectedSupplierId);
    if (!selected) return null;

    const b_stt = (selected as any).b_stt || ((selected as any).status === 'CLOSED' ? '폐업자' : (selected as any).status === 'SUSPENDED' ? '휴업자' : '계속사업자');
    return evaluateSupplierCreditRisk(
      {
        vendorId: selected.id,
        vendorName: selected.client_name,
        bizNo: (selected as any).biz_number || (selected as any).bizNo || '000-00-00000',
        orderAmount: totalAmount,
      },
      { b_stt, valid: true }
    );
  }, [selectedSupplierId, suppliers, totalAmount]);

  const creditRiskResult = liveNtsResult || localCreditResult;

  // 국세청(NTS) OpenAPI 실시간 조회
  useEffect(() => {
    if (!selectedSupplierId) {
      setLiveNtsResult(null);
      return;
    }
    const selected = suppliers.find(s => s.id === selectedSupplierId);
    const bizNo = (selected as any)?.biz_number || (selected as any)?.bizNo;
    if (!bizNo) return;

    let isMounted = true;
    import('@/lib/scm/supplierCreditGuard').then(({ checkVendorCreditLiveWithNts }) => {
      checkVendorCreditLiveWithNts({
        vendorId: selected!.id,
        vendorName: selected!.client_name,
        bizNo,
        orderAmount: totalAmount
      }).then(res => {
        if (isMounted) setLiveNtsResult(res);
      }).catch(err => {
        console.error('Real-time NTS check failed:', err);
      });
    });

    return () => { isMounted = false; };
  }, [selectedSupplierId, suppliers, totalAmount]);

  useEffect(() => {
    if (!appUser?.company_code) return
    const fetchStaff = async () => {
      try {
        const q = query(collection(db, "Users"), where("company_code", "==", appUser.company_code), where("is_approved", "==", true))
        const snap = await getDocs(q)
        const staff = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter((s: any) => {
          // Filter out self
          if (s.id === appUser.uid) return false
          // Keep if same branch and higher/equal rank, or if HQ admin (이사 이상)
          const isHQAdmin = RankWeight[s.rank || '사원'] >= 50 || s.role === 'master'
          const isSameBranchHigherRank = s.branch === appUser.branch && RankWeight[s.rank || '사원'] >= RankWeight[appUser.rank || '사원']
          return isHQAdmin || isSameBranchHigherRank
        })
        setAvailableStaff(staff)
      } catch (err) {
        console.error("Staff fetch error", err)
      }
    }
    fetchStaff()
  }, [appUser])

  const handleItemChange = (idx: number, field: keyof POItem, value: any) => {
    const updated = [...items]
    updated[idx] = {
      ...updated[idx],
      [field]: field === "item_name" || field === "sku_code" ? value : Number(value) || 0
    }
    setItems(updated)
  }

  const handleApproverSelect = (uid: string) => {
    if (!uid) return
    if (selectedApproverIds.includes(uid)) return
    const newIds = [...selectedApproverIds, uid]
    // UI 강제 정렬: 제일 낮은 직급이 왼쪽으로 (RankWeight 오름차순)
    newIds.sort((a, b) => {
      const staffA = availableStaff.find(s => s.id === a)
      const staffB = availableStaff.find(s => s.id === b)
      return RankWeight[staffA?.rank || '사원'] - RankWeight[staffB?.rank || '사원']
    })
    setSelectedApproverIds(newIds)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (creditRiskResult && !creditRiskResult.isAllowed) {
      alert(creditRiskResult.message);
      return;
    }
    setSubmitting(true)
    
    const approvalLine: ApprovalStep[] = selectedApproverIds.map(uid => {
      const s = availableStaff.find(x => x.id === uid)
      return {
        uid: s.id,
        name: s.user_name || '이름 없음',
        rank: s.rank || '사원',
        status: "PENDING"
      }
    })

    const success = await onCreate(selectedSupplierId, requestDate, memo, items, approvalLine)
    setSubmitting(false)
    if (success) {
      onClose()
    }
  }

  return (
    <form onSubmit={handleSubmit} className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 mb-8 shadow-sm flex flex-col gap-5 animate-in slide-in-from-top-4 duration-200">
      <div className="flex justify-between items-center">
        <h3 className="font-bold text-lg text-neutral-800 dark:text-white">{t('구매 발주 기안서 작성')}</h3>
        <button type="button" onClick={onClose} className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors"><X className="w-5 h-5" /></button>
      </div>

      {creditRiskResult?.alarmPayload && (
        <CreditRiskAlarmBanner lang={lang} alarm={creditRiskResult.alarmPayload} />
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-neutral-500 mb-1">{t('납품 공급처 (Supplier)')}</label>
          <select required value={selectedSupplierId} disabled={submitting} onChange={e => setSelectedSupplierId(e.target.value)} className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm">
            <option value="">{t('공급처를 선택하세요')}</option>
            {suppliers.map(s => <option key={s.id} value={s.id}>{s.client_name}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-neutral-500 mb-1">{t('발주 요구 기한')}</label>
          <input type="date" required value={requestDate} disabled={submitting} onChange={e => setRequestDate(e.target.value)} className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />
        </div>
      </div>

      <div className="border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 bg-neutral-50 dark:bg-neutral-800/20">
        <label className="block text-xs font-semibold text-neutral-500 mb-2">{t('다중 결재선 지정 (선택 시 직급순 자동 정렬)')}</label>
        <div className="flex gap-2 flex-wrap items-center mb-3">
          {selectedApproverIds.map((uid, index) => {
            const s = availableStaff.find(x => x.id === uid)
            return (
              <div key={uid} className="flex items-center gap-1.5 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 px-3 py-1.5 rounded-full text-xs font-bold border border-blue-200 dark:border-blue-800">
                <span className="opacity-50 text-[10px]">{index + 1}{t('차')}</span>
                {s?.user_name} {s?.rank}
                <button type="button" onClick={() => setSelectedApproverIds(prev => prev.filter(id => id !== uid))} className="hover:text-red-500 ml-1"><X className="w-3 h-3"/></button>
              </div>
            )
          })}
          {selectedApproverIds.length === 0 && <span className="text-xs text-neutral-400">{t('지정된 결재자가 없습니다. (바로 최종 확정됩니다.)')}</span>}
        </div>
        <select value="" onChange={e => handleApproverSelect(e.target.value)} className="w-full md:w-64 p-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs font-bold">
          <option value="">{t('+ 결재자 추가 (동일 지점 상급자 / 본사 임원)')}</option>
          {availableStaff.filter(s => !selectedApproverIds.includes(s.id)).map(s => (
            <option key={s.id} value={s.id}>{s.branch !== appUser?.branch ? `[${s.branch}] ` : ''}{s.user_name} {s.rank}</option>
          ))}
        </select>
      </div>

      <div className="border-t border-neutral-200 dark:border-neutral-800 pt-4">
        <div className="flex justify-between items-center mb-3">
          <h4 className="font-bold text-sm text-neutral-800 dark:text-white">{t('구매 신청 품목 내역')}</h4>
          <button type="button" disabled={submitting} onClick={() => setItems([...items, { item_name: "", sku_code: "", qty: 1, unit_price: 0 }])} className="text-xs bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 px-3 py-1.5 rounded-lg font-semibold">{t('품목 추가')}</button>
        </div>

        <div className="space-y-3">
          {items.map((item, idx) => (
            <div key={idx} className="flex flex-col md:flex-row gap-3 items-end">
              <div className="flex-1 w-full">
                <input type="text" required disabled={submitting} value={item.item_name} onChange={e => handleItemChange(idx, "item_name", e.target.value)} placeholder={t('자재명 입력')} className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />
              </div>
              <div className="w-full md:w-44">
                <input type="text" required disabled={submitting} value={item.sku_code} onChange={e => handleItemChange(idx, "sku_code", e.target.value)} placeholder={t('SKU 코드')} className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm font-mono" />
              </div>
              <div className="w-full md:w-28">
                <input type="number" required min={1} disabled={submitting} value={item.qty} onChange={e => handleItemChange(idx, "qty", e.target.value)} className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm font-bold text-right" />
              </div>
              <div className="w-full md:w-36">
                <input type="number" required min={0} disabled={submitting} value={item.unit_price} onChange={e => handleItemChange(idx, "unit_price", e.target.value)} className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm font-bold text-right" />
              </div>
              <div className="w-full md:w-40 p-2.5 bg-neutral-50 dark:bg-neutral-800/40 rounded-xl text-right text-sm font-mono font-bold text-neutral-700 dark:text-neutral-300">
                {formatCurrency((item.qty * item.unit_price))}</div>
              {items.length > 1 && (
                <button type="button" disabled={submitting} onClick={() => setItems(items.filter((_, i) => i !== idx))} className="p-3 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20 rounded-xl"><Trash2 className="w-4.5 h-4.5" /></button>
              )}
            </div>
          ))}
        </div>
      </div>

      <input type="text" disabled={submitting} value={memo} onChange={e => setMemo(e.target.value)} placeholder={t('기안 의견 및 비고')} className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />

      <div className="flex justify-between items-center border-t border-neutral-200 dark:border-neutral-800 pt-4">
        <div>
          <span className="text-xs text-neutral-400 block">{t('총 예상 구매 예산')}</span>
          <span className="text-xl font-black text-blue-600 dark:text-blue-400 font-mono">{formatCurrency(totalAmount)}</span>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="px-5 py-3 bg-neutral-100 dark:bg-neutral-800 rounded-xl text-sm font-bold">{t('취소')}</button>
          <button type="submit" disabled={submitting} className="px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-xl text-sm shadow-md">
            {submitting ? "기안서 상신 중..." : "발주 기안서 결재 상신"}
          </button>
        </div>
      </div>
    </form>
  )
}

