'use client'

import React from 'react'
import { ShieldCheck, AlertTriangle, Activity } from 'lucide-react'
import type { ProviderHealthRecord } from '@/lib/integrations/healthService'

interface IntegrationHealthSummaryProps {
  issueCount: number
  healthProviders: Record<string, ProviderHealthRecord>
  onTestProvider?: (provider: string) => void
  testingProvider?: string | null
}

const TRACKED_PROVIDERS = [
  { id: 'popbill', name: '팝빌 세금계산서' },
  { id: 'codef', name: 'CODEF 카드·은행' },
  { id: 'edi', name: 'EDI 중계' },
  { id: 'gemini', name: 'Gemini AI' },
  { id: 'deepl', name: 'DeepL 번역' },
  { id: 'weather', name: '기상청 날씨' },
  { id: 'tracking', name: '택배 배송추적' },
]

export default function IntegrationHealthSummary({
  issueCount,
  healthProviders,
}: IntegrationHealthSummaryProps) {
  const hasIssues = issueCount > 0

  return (
    <div className={`p-4 rounded-2xl border backdrop-blur-xl transition-all ${
      hasIssues
        ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-300 dark:border-amber-800/50'
        : 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800/50'
    }`}>
      <div className="flex items-center justify-between pb-3 border-b border-black/5 dark:border-white/5">
        <div className="flex items-center gap-2.5">
          {hasIssues ? (
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
          ) : (
            <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
          )}
          <div>
            <h3 className="text-sm font-bold text-neutral-900 dark:text-white">
              {hasIssues ? `문제 감지된 연동: ${issueCount}개` : '모든 외부 연동 서비스 정상 운영 중'}
            </h3>
            <p className="text-xs text-neutral-500">고객앱 실제 호출 실패 및 관리자 연결 테스트 집계 현황</p>
          </div>
        </div>
        <span className={`text-xs px-2.5 py-1 rounded-full font-bold ${
          hasIssues
            ? 'bg-amber-200 dark:bg-amber-900 text-amber-900 dark:text-amber-100'
            : 'bg-emerald-200 dark:bg-emerald-900 text-emerald-900 dark:text-emerald-100'
        }`}>
          {hasIssues ? '주의 요망' : '정상'}
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 mt-3">
        {TRACKED_PROVIDERS.map((p) => {
          const record = healthProviders[p.id]
          const isOk = record?.last_test_ok ?? true
          const failCount = record?.recent_failures?.length ?? 0
          const statusColor = failCount > 0 || !isOk
            ? 'text-rose-600 bg-rose-50 dark:bg-rose-950/40 border-rose-200'
            : 'text-neutral-700 dark:text-neutral-300 bg-white/60 dark:bg-neutral-800/60 border-neutral-200/50'

          return (
            <div key={p.id} className={`p-2 rounded-xl border text-xs flex flex-col items-center justify-center text-center ${statusColor}`}>
              <span className="font-semibold">{p.name}</span>
              <span className="text-[10px] opacity-75 mt-0.5 flex items-center gap-1">
                <Activity className="w-3 h-3" />
                {failCount > 0 ? `실패 ${failCount}건` : isOk ? '정상' : '확인 필요'}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
