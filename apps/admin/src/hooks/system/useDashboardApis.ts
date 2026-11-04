'use client'

import { useState, useEffect } from 'react'
import { auth } from '@/lib/firebase'
import { toast } from 'sonner'

export function useDashboardApis() {
  const [geminiKeys, setGeminiKeys] = useState<string[]>([])
  const [weatherKey, setWeatherKey] = useState('')
  const [storedGeminiKeyCount, setStoredGeminiKeyCount] = useState<number>(0)
  const [storedWeatherKeySaved, setStoredWeatherKeySaved] = useState<boolean>(false)
  const [isSavingDashboardApis, setIsSavingDashboardApis] = useState(false)
  const [isFetchingDashboardApis, setIsFetchingDashboardApis] = useState(true)
  const [dashboardApisLoadFailed, setDashboardApisLoadFailed] = useState(false)

  useEffect(() => {
    const fetchDashboardApis = async () => {
      try {
        const token = await auth?.currentUser?.getIdToken()
        const headers: Record<string, string> = {}
        if (token) headers['Authorization'] = `Bearer ${token}`

        const res = await fetch('/api/admin/system-config?docId=dashboard_apis', { headers })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = await res.json()

        setStoredGeminiKeyCount(data.gemini_keys?.count ?? 0)
        setStoredWeatherKeySaved(data.weather_key?.hasValue === true)
        setGeminiKeys([])
        setWeatherKey('')
        setDashboardApisLoadFailed(false)
      } catch {
        setDashboardApisLoadFailed(true)
        toast.error('대시보드 API 설정을 불러오지 못했습니다.')
      } finally {
        setIsFetchingDashboardApis(false)
      }
    }
    fetchDashboardApis()
  }, [])

  const clearGeminiKeys = async () => {
    if (dashboardApisLoadFailed) {
      toast.error('설정을 정상적으로 불러오지 못한 상태에서는 삭제할 수 없습니다.')
      return
    }

    try {
      const token = await auth?.currentUser?.getIdToken()
      if (!token) throw new Error('인증 세션이 만료되었습니다.')

      const res = await fetch('/api/admin/system-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ docId: 'dashboard_apis', clearFields: ['gemini_keys'] }),
      })

      if (!res.ok) throw new Error('제미나이 키 삭제 실패')

      setStoredGeminiKeyCount(0)
      toast.success('저장된 제미나이 키가 모두 삭제되었습니다.')
    } catch (e: any) {
      toast.error(e?.message || '제미나이 키 삭제 실패')
    }
  }

  const handleSaveDashboardApis = async () => {
    if (dashboardApisLoadFailed) {
      toast.error('설정을 정상적으로 불러오지 못한 상태에서는 저장할 수 없습니다.')
      return
    }

    setIsSavingDashboardApis(true)
    try {
      const token = await auth?.currentUser?.getIdToken()
      if (!token) throw new Error('인증 세션이 만료되었습니다.')

      const payload: Record<string, any> = {}
      const validGeminiKeys = geminiKeys.filter((k) => typeof k === 'string' && k.trim() !== '')
      if (validGeminiKeys.length > 0) payload.gemini_keys = validGeminiKeys
      if (weatherKey.trim()) payload.weather_key = weatherKey.trim()

      const res = await fetch('/api/admin/system-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ docId: 'dashboard_apis', ...payload }),
      })

      if (!res.ok) throw new Error('API 저장 실패')

      toast.success('대시보드 API 키 설정이 저장되었습니다.')
      setGeminiKeys([])
      setWeatherKey('')
    } catch (e: any) {
      toast.error(e?.message || 'API 저장 실패')
    } finally {
      setIsSavingDashboardApis(false)
    }
  }

  return {
    geminiKeys, setGeminiKeys,
    weatherKey, setWeatherKey,
    storedGeminiKeyCount,
    storedWeatherKeySaved,
    isSavingDashboardApis,
    isFetchingDashboardApis,
    clearGeminiKeys,
    handleSaveDashboardApis,
  }
}
