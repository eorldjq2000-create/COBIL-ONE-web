'use client'

import { useState, useEffect, useCallback } from 'react'
import { auth } from '@/lib/firebase'
import { toast } from 'sonner'
import type { ProviderHealthRecord } from '@/lib/integrations/healthService'

export function useIntegrations() {
  const [sections, setSections] = useState<Record<string, any>>({})
  const [healthProviders, setHealthProviders] = useState<Record<string, ProviderHealthRecord>>({})
  const [issueCount, setIssueCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [testingProvider, setTestingProvider] = useState<string | null>(null)
  const [savingSection, setSavingSection] = useState<string | null>(null)

  const fetchIntegrations = useCallback(async () => {
    try {
      const token = await auth?.currentUser?.getIdToken()
      const headers: Record<string, string> = {}
      if (token) headers['Authorization'] = `Bearer ${token}`

      const [intRes, healthRes] = await Promise.all([
        fetch('/api/admin/integrations', { headers }),
        fetch('/api/admin/integrations/health', { headers }),
      ])

      if (intRes.ok) {
        const data = await intRes.json()
        setSections(data.sections || {})
      }
      if (healthRes.ok) {
        const hData = await healthRes.json()
        setHealthProviders(hData.providers || {})
        setIssueCount(hData.issueCount || 0)
      }
    } catch {
      toast.error('연동 정보 및 상태를 불러오지 못했습니다.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchIntegrations()
  }, [fetchIntegrations])

  const testProvider = async (provider: string) => {
    setTestingProvider(provider)
    try {
      const token = await auth?.currentUser?.getIdToken()
      const res = await fetch(`/api/admin/integrations/${provider}/test`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      })
      const result = await res.json()
      if (result.ok) {
        toast.success(`[${provider}] 연결 테스트 성공 (${result.ms}ms)`)
      } else if (result.code === 'RATE_LIMIT_EXCEEDED') {
        toast.warning(`[${provider}] 1분당 최대 3회까지만 테스트 가능합니다.`)
      } else if (result.code === 'UNSUPPORTED') {
        toast.info(`[${provider}] ${result.message || '테스트 미지원'}`)
      } else {
        toast.error(`[${provider}] 테스트 실패: ${result.code}`)
      }
      await fetchIntegrations()
      return result
    } catch {
      toast.error(`[${provider}] 테스트 요청 중 오류가 발생했습니다.`)
      return { ok: false, code: 'REQUEST_ERROR' }
    } finally {
      setTestingProvider(null)
    }
  }

  const updateSection = async (section: string, payload: Record<string, any>) => {
    setSavingSection(section)
    try {
      const token = await auth?.currentUser?.getIdToken()
      const res = await fetch(`/api/admin/integrations/${section}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || '저장 실패')
      }
      toast.success(`[${section}] 연동 설정이 성공적으로 저장되었습니다.`)
      await fetchIntegrations()
      return { ok: true }
    } catch (err: any) {
      toast.error(err?.message || '저장 중 오류가 발생했습니다.')
      return { ok: false }
    } finally {
      setSavingSection(null)
    }
  }

  return {
    sections,
    healthProviders,
    issueCount,
    loading,
    testingProvider,
    savingSection,
    testProvider,
    updateSection,
    refetch: fetchIntegrations,
  }
}
