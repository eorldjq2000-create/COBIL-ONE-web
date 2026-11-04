"use client"

import React, { useState, useEffect } from 'react'
import { KeyRound, ShieldCheck, Cloud, FileSpreadsheet, CreditCard, Truck, FileText } from 'lucide-react'
import { auth, db } from '@/lib/firebase'
import { doc, getDoc } from 'firebase/firestore'
import { toast } from 'sonner'

interface CompanyApiConfigTabProps {
  companyId: string
  companyName: string
}

export default function CompanyApiConfigTab({ companyId, companyName }: CompanyApiConfigTabProps) {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [mlDemandEnabled, setMlDemandEnabled] = useState(false)
  const [dhlEnabled, setDhlEnabled] = useState(false)
  const [dhlKey, setDhlKey] = useState("")
  const [popbillEnabled, setPopbillEnabled] = useState(false)
  const [popbillId, setPopbillId] = useState("")
  const [popbillKey, setPopbillKey] = useState("")
  const [codefEnabled, setCodefEnabled] = useState(false)
  const [codefClientId, setCodefClientId] = useState("")
  const [codefSecret, setCodefSecret] = useState("")
  const [tradeDocPilot, setTradeDocPilot] = useState(false)

  useEffect(() => {
    const fetchApiSettings = async () => {
      try {
        const [apiSnap, flagSnap] = await Promise.all([
          getDoc(doc(db, "Companies", companyId, "Settings", "APIs")),
          getDoc(doc(db, "Companies", companyId, "Settings", "FeatureFlags")),
        ])
        if (apiSnap.exists()) {
          const d = apiSnap.data()
          setMlDemandEnabled(d.common_apis?.ml_demand_sensing?.enabled ?? false)
          setDhlEnabled(d.carrier_apis?.dhl?.enabled ?? false)
          setDhlKey(d.carrier_apis?.dhl?.api_key ?? "")
          setPopbillEnabled(d.tax_apis?.popbill?.enabled ?? false)
          setPopbillId(d.tax_apis?.popbill?.id ?? "")
          setPopbillKey(d.tax_apis?.popbill?.auth_key ?? "")
          setCodefEnabled(d.finance_apis?.codef?.enabled ?? false)
          setCodefClientId(d.finance_apis?.codef?.client_id ?? "")
          setCodefSecret(d.finance_apis?.codef?.client_secret ?? "")
        }
        if (flagSnap.exists()) {
          setTradeDocPilot(flagSnap.data()?.tradeDocPilot === true)
        }
      } catch (err) {
        console.error("API settings load error:", err)
      } finally {
        setLoading(false)
      }
    }
    fetchApiSettings()
  }, [companyId])

  const handleToggle = (setter: React.Dispatch<React.SetStateAction<boolean>>, currentVal: boolean) => {
    setter(!currentVal)
    toast.info("스위치 상태가 변경되었습니다. (저장 시 적용)", { duration: 1500 })
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      const token = await auth.currentUser?.getIdToken()
      const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }

      await Promise.all([
        fetch('/api/admin/company-config', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            companyId,
            settings: {
              common_apis: { ml_demand_sensing: { enabled: mlDemandEnabled } },
              carrier_apis: { dhl: { enabled: dhlEnabled, api_key: dhlKey.trim() } },
              tax_apis: { popbill: { enabled: popbillEnabled, id: popbillId.trim(), auth_key: popbillKey.trim() } },
              finance_apis: { codef: { enabled: codefEnabled, client_id: codefClientId.trim(), client_secret: codefSecret.trim() } },
            },
          }),
        }),
        fetch(`/api/admin/companies/${companyId}/integrations`, {
          method: 'PUT',
          headers,
          body: JSON.stringify({ tradeDocPilot }),
        }),
      ])

      toast.success(`[${companyName}] 기업 API 관제 설정이 저장되었습니다.`)
    } catch (err: any) {
      console.error("API settings save error:", err)
      toast.error(err.message || "설정 저장에 실패했습니다.")
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return <div className="text-xs text-neutral-400 animate-pulse py-4 text-center">API 관제 설정 불러오는 중...</div>
  }

  return (
    <div className="space-y-4 text-xs animate-in fade-in duration-200">
      <div className="p-3 bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 rounded-xl flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          <span className="font-bold text-emerald-900 dark:text-emerald-200">
            기본 활성화 서비스: Document AI 무역 OCR (AI 코인 소진) & OpenWeather 실시간 날씨
          </span>
        </div>
        <span className="text-[10px] font-bold bg-emerald-600 text-white px-2 py-0.5 rounded">전사 기본 제공</span>
      </div>

      <div className="flex items-center justify-between pt-1">
        <h5 className="font-bold text-neutral-800 dark:text-neutral-200 flex items-center gap-1.5">
          <KeyRound className="w-4 h-4 text-indigo-500" /> 특수 연동 모듈 및 파일럿 관제
        </h5>
        <button onClick={handleSave} disabled={saving} className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg transition shadow-xs disabled:opacity-50">
          {saving ? "저장 중..." : "API 관제 저장"}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="p-3.5 bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200/70 dark:border-neutral-800 flex items-center justify-between">
          <div>
            <span className="font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-1.5">
              <Cloud className="w-3.5 h-3.5 text-purple-500" /> 1. GCP ML 수요예측 (안전재고 AI 추천)
            </span>
            <p className="text-[11px] text-neutral-400 mt-0.5">과거 출하량 & 리드타임 학습 기반 재주문점 추천</p>
          </div>
          <input type="checkbox" checked={mlDemandEnabled} onChange={() => handleToggle(setMlDemandEnabled, mlDemandEnabled)} className="w-4 h-4 accent-indigo-600 rounded cursor-pointer" />
        </div>

        <div className="p-3.5 bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200/70 dark:border-neutral-800 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-1.5">
              <Truck className="w-3.5 h-3.5 text-amber-500" /> 2. DHL / FedEx 해외물류 추적
            </span>
            <input type="checkbox" checked={dhlEnabled} onChange={() => handleToggle(setDhlEnabled, dhlEnabled)} className="w-4 h-4 accent-indigo-600 rounded cursor-pointer" />
          </div>
          {dhlEnabled && (
            <input type="password" value={dhlKey} onChange={e => setDhlKey(e.target.value)} placeholder="기업 전용 DHL API Key" className="w-full p-2 bg-neutral-50 dark:bg-black border rounded-lg text-xs" />
          )}
        </div>

        <div className="p-3.5 bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200/70 dark:border-neutral-800 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-1.5">
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" /> 3. 팝빌 (국세청 전자세금계산서)
            </span>
            <input type="checkbox" checked={popbillEnabled} onChange={() => handleToggle(setPopbillEnabled, popbillEnabled)} className="w-4 h-4 accent-indigo-600 rounded cursor-pointer" />
          </div>
          {popbillEnabled && (
            <div className="grid grid-cols-2 gap-2">
              <input type="text" value={popbillId} onChange={e => setPopbillId(e.target.value)} placeholder="팝빌 ID" className="p-2 bg-neutral-50 dark:bg-black border rounded-lg text-xs" />
              <input type="password" value={popbillKey} onChange={e => setPopbillKey(e.target.value)} placeholder="팝빌 인증키" className="p-2 bg-neutral-50 dark:bg-black border rounded-lg text-xs" />
            </div>
          )}
        </div>

        <div className="p-3.5 bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200/70 dark:border-neutral-800 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5 text-blue-500" /> 4. 코드에프 (법인카드/계좌 스크래핑)
            </span>
            <input type="checkbox" checked={codefEnabled} onChange={() => handleToggle(setCodefEnabled, codefEnabled)} className="w-4 h-4 accent-indigo-600 rounded cursor-pointer" />
          </div>
          {codefEnabled && (
            <div className="grid grid-cols-2 gap-2">
              <input type="text" value={codefClientId} onChange={e => setCodefClientId(e.target.value)} placeholder="Client ID" className="p-2 bg-neutral-50 dark:bg-black border rounded-lg text-xs" />
              <input type="password" value={codefSecret} onChange={e => setCodefSecret(e.target.value)} placeholder="Client Secret" className="p-2 bg-neutral-50 dark:bg-black border rounded-lg text-xs" />
            </div>
          )}
        </div>

        <div className="p-3.5 bg-white dark:bg-neutral-900 rounded-xl border border-blue-200/70 dark:border-blue-900/50 flex items-center justify-between md:col-span-2">
          <div>
            <span className="font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-blue-600" /> 5. 무역서류 파일럿 (tradeDocPilot)
            </span>
            <p className="text-[11px] text-neutral-400 mt-0.5">해당 기업에 한해 무역 서류(B/L, Packing List 등) 모듈 사전 허용 (T-6)</p>
          </div>
          <input type="checkbox" checked={tradeDocPilot} onChange={() => handleToggle(setTradeDocPilot, tradeDocPilot)} className="w-4 h-4 accent-blue-600 rounded cursor-pointer" />
        </div>
      </div>
    </div>
  )
}
