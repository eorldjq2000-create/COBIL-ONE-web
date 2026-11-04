'use client'

import React, { useState } from 'react'
import { KeyRound, Check, RefreshCw, AlertCircle, ChevronDown, Save } from 'lucide-react'
import type { ProviderHealthRecord } from '@/lib/integrations/healthService'

interface KeyItem {
  key: string
  label: string
  secret: boolean
  set: boolean
  last4?: string
  value?: any
  enabled?: boolean
  customerReadPath?: string
  specDiffNote?: string
}

interface IntegrationSectionCardProps {
  sectionKey: string
  title: string
  description: string
  keys: KeyItem[]
  healthRecord?: ProviderHealthRecord
  onTest?: (provider: string) => Promise<any>
  onSave?: (section: string, payload: Record<string, any>) => Promise<any>
  testing?: boolean
  saving?: boolean
}

export default function IntegrationSectionCard({
  sectionKey,
  title,
  description,
  keys,
  healthRecord,
  onTest,
  onSave,
  testing = false,
  saving = false,
}: IntegrationSectionCardProps) {
  const [formData, setFormData] = useState<Record<string, any>>({})
  const [editingSecrets, setEditingSecrets] = useState<Record<string, boolean>>({})
  const [showFailures, setShowFailures] = useState(false)

  const handleFieldChange = (key: string, value: any) => {
    setFormData((prev) => ({ ...prev, [key]: value }))
  }

  const toggleSecretEdit = (key: string) => {
    setEditingSecrets((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const handleSaveClick = async () => {
    if (onSave) {
      await onSave(sectionKey, formData)
      setEditingSecrets({})
      setFormData({})
    }
  }

  const recentFailures = healthRecord?.recent_failures || []
  const hasFailures = recentFailures.length > 0
  const isHealthy = healthRecord?.last_test_ok ?? true

  return (
    <div className="bg-white/60 dark:bg-neutral-900/60 backdrop-blur-xl p-5 rounded-2xl border border-white/40 dark:border-neutral-700/50 shadow-xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-neutral-200/50 dark:border-neutral-700/50">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="font-bold text-neutral-900 dark:text-white text-base">{title}</h3>
            <span className={`text-[11px] px-2 py-0.5 rounded-md font-semibold ${
              isHealthy && !hasFailures
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
            }`}>
              {isHealthy && !hasFailures ? '정상 운영' : '점검 요망'}
            </span>
          </div>
          <p className="text-xs text-neutral-500 mt-0.5">{description}</p>
        </div>

        <div className="flex items-center gap-2">
          {onTest && (
            <button
              type="button"
              onClick={() => onTest(sectionKey)}
              disabled={testing}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 flex items-center gap-1.5 transition disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${testing ? 'animate-spin' : ''}`} />
              {testing ? '테스트 중...' : '연결 테스트'}
            </button>
          )}
          {onSave && (
            <button
              type="button"
              onClick={handleSaveClick}
              disabled={saving}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1.5 transition disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? '저장 중...' : '설정 저장'}
            </button>
          )}
        </div>
      </div>

      <div className="space-y-3">
        {keys.map((k) => (
          <div key={k.key} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-xl bg-white/40 dark:bg-neutral-800/40 border border-neutral-200/40 dark:border-neutral-700/40 text-xs">
            <div className="min-w-0 flex-1">
              <span className="font-semibold text-neutral-800 dark:text-neutral-200">{k.label}</span>
              <p className="text-[11px] text-neutral-400 font-mono truncate">{k.key}</p>
            </div>

            <div className="flex items-center gap-2">
              {k.secret ? (
                editingSecrets[k.key] || !k.set ? (
                  <div className="flex items-center gap-1">
                    <input
                      type="password"
                      placeholder="새 비밀값 입력"
                      value={formData[k.key] ?? ''}
                      onChange={(e) => handleFieldChange(k.key, e.target.value)}
                      className="px-2.5 py-1 rounded-lg border bg-white dark:bg-black text-xs w-48"
                    />
                    {k.set && (
                      <button type="button" onClick={() => toggleSecretEdit(k.key)} className="text-[11px] text-neutral-400 hover:underline">취소</button>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-neutral-500 bg-neutral-100 dark:bg-neutral-900 px-2 py-0.5 rounded">
                      ••••{k.last4 || '****'}
                    </span>
                    <button type="button" onClick={() => toggleSecretEdit(k.key)} className="text-xs text-blue-600 dark:text-blue-400 hover:underline">
                      변경
                    </button>
                  </div>
                )
              ) : typeof k.enabled === 'boolean' || k.key.includes('enabled') || k.key.startsWith('is') ? (
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData[k.key] !== undefined ? Boolean(formData[k.key]) : Boolean(k.enabled ?? k.set)}
                    onChange={(e) => handleFieldChange(k.key, e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-9 h-5 bg-neutral-300 dark:bg-neutral-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all dark:border-neutral-500 peer-checked:bg-blue-600"></div>
                </label>
              ) : (
                <input
                  type="text"
                  placeholder="설정값"
                  value={formData[k.key] ?? (k.value || '')}
                  onChange={(e) => handleFieldChange(k.key, e.target.value)}
                  className="px-2.5 py-1 rounded-lg border bg-white dark:bg-black text-xs w-48"
                />
              )}
            </div>
          </div>
        ))}
      </div>

      {hasFailures && (
        <div className="pt-2 border-t border-neutral-200/50 dark:border-neutral-700/50">
          <button
            type="button"
            onClick={() => setShowFailures(!showFailures)}
            className="flex items-center justify-between w-full text-xs text-rose-600 dark:text-rose-400 font-medium py-1"
          >
            <span className="flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5" />
              최근 발생 실패 내역 ({recentFailures.length}건)
            </span>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showFailures ? 'rotate-180' : ''}`} />
          </button>
          {showFailures && (
            <div className="mt-2 space-y-1.5 text-xs bg-rose-50/50 dark:bg-rose-950/20 p-2.5 rounded-xl border border-rose-200/50">
              {recentFailures.slice(-3).reverse().map((fail, idx) => (
                <div key={idx} className="flex items-center justify-between text-[11px] font-mono text-neutral-600 dark:text-neutral-400">
                  <span>[{fail.code}] {fail.route}</span>
                  <span>{new Date(fail.at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
