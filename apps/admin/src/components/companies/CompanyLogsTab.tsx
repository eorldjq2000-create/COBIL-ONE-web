"use client"

import React, { useState, useEffect } from 'react'
import { History } from 'lucide-react'
import { auth } from '@/lib/firebase'

interface CompanyLogsTabProps {
  companyId: string
  companyName: string
}

export default function CompanyLogsTab({
  companyId,
  companyName
}: CompanyLogsTabProps) {
  const [logs, setLogs] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!companyId || !companyId.trim()) {
      setLoading(false)
      setLogs([])
      setError(null)
      return
    }

    const fetchLogs = async () => {
      setLoading(true)
      setError(null)
      try {
        const token = await auth.currentUser?.getIdToken?.()
        const headers: Record<string, string> = {}
        if (token) headers['Authorization'] = `Bearer ${token}`

        const res = await fetch(
          `/api/admin/audit-log?companyId=${encodeURIComponent(companyId)}&limit=20`,
          { headers }
        )
        if (!res.ok) throw new Error('FETCH_FAILED')
        const data = await res.json()
        setLogs(data.rows || [])
      } catch (err) {
        console.error("Admin logs error:", err)
        setError("감사 로그를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.")
      } finally {
        setLoading(false)
      }
    }
    fetchLogs()
  }, [companyId])

  return (
    <div className="space-y-4 text-xs animate-in fade-in duration-200">
      <div className="bg-white dark:bg-neutral-900 p-4 rounded-xl border border-neutral-200/70 dark:border-neutral-800 space-y-3">
        <h5 className="font-bold text-neutral-800 dark:text-neutral-200 flex items-center gap-1.5">
          <History className="w-4 h-4 text-indigo-500" /> 관리자 활동 및 변경 감사 로그 ({logs.length}건)
        </h5>

        {loading ? (
          <div className="p-4 text-center text-neutral-400 italic">로그 불러오는 중...</div>
        ) : !companyId || !companyId.trim() ? (
          <div className="p-4 text-center text-neutral-400 italic">회사 ID가 지정되지 않았습니다.</div>
        ) : error ? (
          <div className="p-4 text-center text-red-500 dark:text-red-400 italic">{error}</div>
        ) : logs.length === 0 ? (
          <div className="p-4 text-center text-neutral-400 italic">최근 관리자 변경 로그가 없습니다.</div>
        ) : (
          <div className="max-h-48 overflow-y-auto border border-neutral-100 dark:border-neutral-800 rounded-xl divide-y divide-neutral-100 dark:divide-neutral-800 custom-scrollbar">
            {logs.map((log) => (
              <div key={log.id} className="p-3 flex items-center justify-between hover:bg-neutral-50 dark:hover:bg-neutral-850">
                <div>
                  <span className="font-bold text-neutral-900 dark:text-neutral-100">{log.action || log.action_type || 'UPDATE'}</span>
                  <p className="text-[11px] text-neutral-500 mt-0.5">{log.details || '설정 갱신'}</p>
                </div>
                <span className="text-[10px] text-neutral-400 font-mono">
                  {log.operator_name || log.admin_email || 'admin'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
