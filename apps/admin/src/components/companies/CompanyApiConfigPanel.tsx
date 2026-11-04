"use client"

import React, { useState, useEffect } from 'react'
import { KeyRound, Thermometer, FileSpreadsheet, CreditCard, Banknote, Info } from 'lucide-react'
import { getAuth } from 'firebase/auth'
import { toast } from 'sonner'

export default function CompanyApiConfigPanel({ companyId, companyName }: { companyId: string; companyName: string }) {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [w, setW] = useState({ on: false, initOn: false, hasKey: false, key: '', clear: false })
  const [b, setB] = useState({ on: false, initOn: false, hasId: false, maskedId: null as string | null, id: '', hasSec: false, sec: '', clear: false })
  const [c, setC] = useState<{ card: boolean | null; initCard: boolean | null; tax: boolean | null; initTax: boolean | null }>({ card: null, initCard: null, tax: null, initTax: null })

  useEffect(() => {
    (async () => {
      try {
        const token = await getAuth().currentUser?.getIdToken()
        if (!token) return
        const [cRes, kRes] = await Promise.all([
          fetch(`/api/admin/company-config?companyId=${companyId}`, { headers: { Authorization: `Bearer ${token}` } }),
          fetch(`/api/admin/companies/${companyId}/api-keys`, { headers: { Authorization: `Bearer ${token}` } })
        ])
        if (cRes.ok) {
          const cfg = await cRes.json()
          const card = typeof cfg.card_enabled === 'boolean' ? cfg.card_enabled : null
          const tax = typeof cfg.tax_invoice_enabled === 'boolean' ? cfg.tax_invoice_enabled : null
          setC({ card, initCard: card, tax, initTax: tax })
        }
        if (kRes.ok) {
          const { weather = {}, bank = {} } = await kRes.json()
          setW({ on: Boolean(weather.enabled), initOn: Boolean(weather.enabled), hasKey: Boolean(weather.has_key), key: '', clear: false })
          setB({ on: Boolean(bank.enabled), initOn: Boolean(bank.enabled), hasId: Boolean(bank.has_client_id), maskedId: bank.client_id_masked || null, id: '', hasSec: Boolean(bank.has_client_secret), sec: '', clear: false })
        }
      } catch (err) {
        console.error('Failed to load API settings:', err)
      } finally {
        setLoading(false)
      }
    })()
  }, [companyId])

  const handleSave = async () => {
    setSaving(true)
    try {
      const token = await getAuth().currentUser?.getIdToken()
      if (!token) throw new Error('인증 토큰이 없습니다.')
      const chgCfg: Record<string, boolean | null> = {}
      if (c.card !== c.initCard) chgCfg.card_enabled = c.card
      if (c.tax !== c.initTax) chgCfg.tax_invoice_enabled = c.tax
      if (Object.keys(chgCfg).length > 0) {
        const r = await fetch('/api/admin/company-config', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ companyId, settings: chgCfg }) })
        if (!r.ok) throw new Error('회사 설정 저장 실패')
        setC(prev => ({ ...prev, initCard: prev.card, initTax: prev.tax }))
      }
      const putBody: Record<string, any> = {}, clearList: string[] = []
      const wObj: Record<string, any> = {}, bObj: Record<string, any> = {}
      if (w.on !== w.initOn) wObj.enabled = w.on
      if (w.key.trim()) wObj.api_key = w.key.trim()
      if (w.clear) clearList.push('weather_api_key')
      if (Object.keys(wObj).length) putBody.weather = wObj
      if (b.on !== b.initOn) bObj.enabled = b.on
      if (b.id.trim()) bObj.codef_client_id = b.id.trim()
      if (b.sec.trim()) bObj.codef_client_secret = b.sec.trim()
      if (b.clear) clearList.push('codef_client_secret')
      if (Object.keys(bObj).length) putBody.bank = bObj
      if (clearList.length) putBody.clear = clearList

      if (Object.keys(putBody).length) {
        const res = await fetch(`/api/admin/companies/${companyId}/api-keys`, { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(putBody) })
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'API 키 저장 실패')
        const upd = await res.json()
        setW({ on: upd.weather.enabled, initOn: upd.weather.enabled, hasKey: upd.weather.has_key, key: '', clear: false })
        setB({ on: upd.bank.enabled, initOn: upd.bank.enabled, hasId: upd.bank.has_client_id, maskedId: upd.bank.client_id_masked, id: '', hasSec: upd.bank.has_client_secret, sec: '', clear: false })
      }
      toast.success(`${companyName} API 연동 설정이 저장되었습니다.`)
    } catch (err: any) {
      toast.error(err.message || '설정 저장에 실패했습니다.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <div className="text-sm text-gray-500 animate-pulse py-4">API 설정 불러오는 중...</div>

  const toggleCls = "w-9 h-5 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"
  const cardCls = "bg-gray-50 dark:bg-neutral-900/50 p-4 rounded-xl border border-gray-100 dark:border-neutral-800 flex flex-col justify-between"

  return (
    <div className="mt-6 border-t pt-4">
      <h4 className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-4 flex items-center gap-2">
        <KeyRound className="w-4 h-4 text-indigo-500" /> [{companyName}] API 연동 및 기능 온오프 개별 제어
      </h4>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className={cardCls}>
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="font-bold text-gray-800 dark:text-gray-200 text-sm flex items-center gap-1.5"><Thermometer className="w-4 h-4 text-orange-500" /> 날씨 API (OpenWeather)</span>
              <label htmlFor="company-toggle-weather" className="relative inline-flex items-center cursor-pointer">
                <input id="company-toggle-weather" type="checkbox" checked={w.on} onChange={e => setW(p => ({ ...p, on: e.target.checked }))} className="sr-only peer" />
                <div className={toggleCls}></div>
              </label>
            </div>
            {w.on && (
              <div className="mt-2 space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-gray-500">
                  <span>상태: <strong className={w.clear ? 'text-amber-600' : w.hasKey ? 'text-emerald-600' : 'text-gray-400'}>{w.clear ? '삭제 예정' : w.hasKey ? '설정됨' : '미설정'}</strong></span>
                  {w.hasKey && <button type="button" onClick={() => setW(p => ({ ...p, clear: !p.clear, key: '' }))} className="text-red-500 underline text-[11px]">{w.clear ? '취소' : '비우기'}</button>}
                </div>
                <input type="password" value={w.key} onChange={e => setW(p => ({ ...p, key: e.target.value, clear: false }))} placeholder={w.hasKey ? "새 API Key (변경 시 입력)" : "OpenWeather API Key"} className="w-full p-2 border rounded-lg bg-white dark:bg-black text-neutral-900 dark:text-white" />
              </div>
            )}
          </div>
        </div>

        <div className={cardCls}>
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="font-bold text-gray-800 dark:text-gray-200 text-sm flex items-center gap-1.5"><FileSpreadsheet className="w-4 h-4 text-emerald-500" /> 전자세금계산서</span>
              <TriStateControl id="company-toggle-tax-invoice" value={c.tax} onChange={tax => setC(p => ({ ...p, tax }))} nullLabel="전역 따름" />
            </div>
            <div className="flex items-center gap-2 p-2 bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/50 rounded-lg text-xs text-emerald-700 dark:text-emerald-300">
              <Info className="w-4 h-4 shrink-0 text-emerald-500" /><span>팝빌 키는 시스템 전역 설정에서 관리합니다</span>
            </div>
          </div>
        </div>

        <div className={cardCls}>
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="font-bold text-gray-800 dark:text-gray-200 text-sm flex items-center gap-1.5"><CreditCard className="w-4 h-4 text-blue-500" /> 카드 자동수집 (공용 CODEF)</span>
              <TriStateControl id="company-toggle-card" value={c.card} onChange={card => setC(p => ({ ...p, card }))} nullLabel="미설정(차단)" />
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">카드 자동수집은 회사별로 &apos;허용&apos;해야 켜집니다</p>
            <div className="flex items-center gap-2 p-2 bg-blue-50/60 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/50 rounded-lg text-xs text-blue-700 dark:text-blue-300">
              <Info className="w-4 h-4 shrink-0 text-blue-500" /><span>카드 키는 시스템 API 설정의 공용 키를 씁니다</span>
            </div>
          </div>
        </div>

        <div className={cardCls}>
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="font-bold text-gray-800 dark:text-gray-200 text-sm flex items-center gap-1.5"><Banknote className="w-4 h-4 text-purple-500" /> 실시간 계좌 조회 (코드에프)</span>
              <label htmlFor="company-toggle-bank" className="relative inline-flex items-center cursor-pointer">
                <input id="company-toggle-bank" type="checkbox" checked={b.on} onChange={e => setB(p => ({ ...p, on: e.target.checked }))} className="sr-only peer" />
                <div className={toggleCls}></div>
              </label>
            </div>
            {b.on && (
              <div className="mt-2 space-y-2 text-xs">
                <div>
                  <div className="text-gray-500 mb-0.5">Client ID: <strong className="text-neutral-700 dark:text-neutral-300">{b.maskedId || (b.hasId ? '설정됨' : '미설정')}</strong></div>
                  <input type="text" value={b.id} onChange={e => setB(p => ({ ...p, id: e.target.value }))} placeholder={b.hasId ? "새 Client ID (변경 시 입력)" : "Client ID"} className="w-full p-2 border rounded-lg bg-white dark:bg-black text-neutral-900 dark:text-white" />
                </div>
                <div>
                  <div className="flex justify-between text-gray-500 mb-0.5">
                    <span>Secret: <strong className={b.clear ? 'text-amber-600' : b.hasSec ? 'text-emerald-600' : 'text-gray-400'}>{b.clear ? '삭제 예정' : b.hasSec ? '설정됨' : '미설정'}</strong></span>
                    {b.hasSec && <button type="button" onClick={() => setB(p => ({ ...p, clear: !p.clear, sec: '' }))} className="text-red-500 underline text-[11px]">{b.clear ? '취소' : '비우기'}</button>}
                  </div>
                  <input type="password" value={b.sec} onChange={e => setB(p => ({ ...p, sec: e.target.value, clear: false }))} placeholder={b.hasSec ? "새 Secret (변경 시 입력)" : "Client Secret"} className="w-full p-2 border rounded-lg bg-white dark:bg-black text-neutral-900 dark:text-white" />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="mt-4 flex justify-end">
        <button onClick={handleSave} disabled={saving} className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg text-xs transition-colors shadow-sm disabled:opacity-50">
          {saving ? '저장 중...' : 'API 연동 설정 저장'}
        </button>
      </div>
    </div>
  )
}

function TriStateControl({ value, onChange, id, nullLabel = '전역 따름' }: { value: boolean | null; onChange: (v: boolean | null) => void; id: string; nullLabel?: string }) {
  return (
    <div className="inline-flex rounded-lg border border-gray-200 dark:border-neutral-700 p-0.5 bg-gray-100 dark:bg-neutral-800 text-xs" id={id}>
      <button type="button" onClick={() => onChange(null)} className={`px-2 py-1 rounded-md font-medium transition-all ${value === null ? 'bg-white dark:bg-neutral-900 text-gray-900 dark:text-white shadow-sm font-semibold' : 'text-gray-500 hover:text-gray-900 dark:text-gray-400'}`}>{nullLabel}</button>
      <button type="button" onClick={() => onChange(true)} className={`px-2 py-1 rounded-md font-medium transition-all ${value === true ? 'bg-blue-600 text-white shadow-sm font-semibold' : 'text-gray-500 hover:text-gray-900 dark:text-gray-400'}`}>허용</button>
      <button type="button" onClick={() => onChange(false)} className={`px-2 py-1 rounded-md font-medium transition-all ${value === false ? 'bg-red-600 text-white shadow-sm font-semibold' : 'text-gray-500 hover:text-gray-900 dark:text-gray-400'}`}>차단</button>
    </div>
  )
}
