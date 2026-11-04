'use client'

import { useState, useEffect } from 'react'
import { auth } from '@/lib/firebase'
import { logAdminAction } from '@/lib/auditLogger'
import { toast } from 'sonner'
import { useAuth } from '@/contexts/AuthContext'

export function useGlobalApis() {
  const { appUser } = useAuth()

  const [apiWeatherEnabled, setApiWeatherEnabled] = useState(false)
  const [apiWeatherKey, setApiWeatherKey] = useState('')
  const [apiTrackingEnabled, setApiTrackingEnabled] = useState(false)
  const [apiTrackingKey, setApiTrackingKey] = useState('')
  const [apiTaxInvoiceEnabled, setApiTaxInvoiceEnabled] = useState(false)
  const [apiPopbillId, setApiPopbillId] = useState('')
  const [apiPopbillAuthKey, setApiPopbillAuthKey] = useState('')
  const [apiCardEnabled, setApiCardEnabled] = useState(false)
  const [apiCodefCardClientId, setApiCodefCardClientId] = useState('')
  const [apiCodefCardClientSecret, setApiCodefCardClientSecret] = useState('')
  const [apiBankEnabled, setApiBankEnabled] = useState(false)
  const [apiCodefBankClientId, setApiCodefBankClientId] = useState('')
  const [apiCodefBankClientSecret, setApiCodefBankClientSecret] = useState('')
  const [apiOcrEnabled, setApiOcrEnabled] = useState(false)
  const [apiOpenAiKey, setApiOpenAiKey] = useState('')
  const [apiUpstageKey, setApiUpstageKey] = useState('')
  const [apiGeminiKey, setApiGeminiKey] = useState('')
  const [apiActiveOcrProvider, setApiActiveOcrProvider] = useState('upstage')

  const [isSavingGlobalApis, setIsSavingGlobalApis] = useState(false)
  const [isFetchingGlobalApis, setIsFetchingGlobalApis] = useState(true)
  const [globalApisLoadFailed, setGlobalApisLoadFailed] = useState(false)

  useEffect(() => {
    const fetchGlobalApis = async () => {
      try {
        const token = await auth?.currentUser?.getIdToken()
        const headers: Record<string, string> = {}
        if (token) headers['Authorization'] = `Bearer ${token}`

        const res = await fetch('/api/admin/system-config?docId=global_apis', { headers })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = await res.json()

        setApiWeatherEnabled(data.weather_enabled ?? false)
        setApiTrackingEnabled(data.tracking_enabled ?? false)
        setApiTaxInvoiceEnabled(data.tax_invoice_enabled ?? false)
        setApiCardEnabled(data.card_enabled ?? false)
        setApiBankEnabled(data.bank_enabled ?? false)
        setApiOcrEnabled(data.ocr_enabled ?? false)
        setApiActiveOcrProvider(data.active_ocr_provider || 'upstage')

        setGlobalApisLoadFailed(false)
      } catch {
        setGlobalApisLoadFailed(true)
        toast.error('글로벌 공유 API 설정을 불러오지 못했습니다.')
      } finally {
        setIsFetchingGlobalApis(false)
      }
    }
    fetchGlobalApis()
  }, [])

  const handleSaveGlobalApis = async () => {
    if (globalApisLoadFailed) {
      toast.error('설정을 정상적으로 불러오지 못한 상태에서는 저장할 수 없습니다.')
      return
    }

    setIsSavingGlobalApis(true)
    try {
      const token = await auth?.currentUser?.getIdToken()
      if (!token) throw new Error('인증 세션이 만료되었습니다.')

      const payload: Record<string, any> = {
        weather_enabled: apiWeatherEnabled,
        tracking_enabled: apiTrackingEnabled,
        tax_invoice_enabled: apiTaxInvoiceEnabled,
        card_enabled: apiCardEnabled,
        bank_enabled: apiBankEnabled,
        ocr_enabled: apiOcrEnabled,
        active_ocr_provider: apiActiveOcrProvider,
      }

      if (apiWeatherKey.trim()) payload.weather_key = apiWeatherKey.trim()
      if (apiTrackingKey.trim()) payload.tracking_api_key = apiTrackingKey.trim()
      if (apiPopbillId.trim()) payload.popbill_id = apiPopbillId.trim()
      if (apiPopbillAuthKey.trim()) payload.popbill_auth_key = apiPopbillAuthKey.trim()
      if (apiCodefCardClientId.trim()) payload.codef_card_client_id = apiCodefCardClientId.trim()
      if (apiCodefCardClientSecret.trim()) payload.codef_card_client_secret = apiCodefCardClientSecret.trim()
      if (apiCodefBankClientId.trim()) payload.codef_bank_client_id = apiCodefBankClientId.trim()
      if (apiCodefBankClientSecret.trim()) payload.codef_bank_client_secret = apiCodefBankClientSecret.trim()
      if (apiOpenAiKey.trim()) payload.openai_key = apiOpenAiKey.trim()
      if (apiUpstageKey.trim()) payload.upstage_key = apiUpstageKey.trim()
      if (apiGeminiKey.trim()) payload.gemini_key = apiGeminiKey.trim()

      const res = await fetch('/api/admin/system-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ docId: 'global_apis', ...payload }),
      })

      if (!res.ok) throw new Error('API 설정 저장 실패')

      toast.success('글로벌 공유 API 설정이 성공적으로 저장되었습니다.')
      setApiWeatherKey('')
      setApiTrackingKey('')
      setApiPopbillId('')
      setApiPopbillAuthKey('')
      setApiCodefCardClientId('')
      setApiCodefCardClientSecret('')
      setApiCodefBankClientId('')
      setApiCodefBankClientSecret('')
      setApiOpenAiKey('')
      setApiUpstageKey('')
      setApiGeminiKey('')

      if (appUser) {
        await logAdminAction('UPDATE_GLOBAL_APIS', 'global_apis', '글로벌 공유 API 연동 설정 변경 완료')
      }
    } catch (err: any) {
      toast.error(err?.message || 'API 설정 저장에 실패했습니다.')
    } finally {
      setIsSavingGlobalApis(false)
    }
  }

  return {
    apiWeatherEnabled, setApiWeatherEnabled,
    apiWeatherKey, setApiWeatherKey,
    apiTrackingEnabled, setApiTrackingEnabled,
    apiTrackingKey, setApiTrackingKey,
    apiTaxInvoiceEnabled, setApiTaxInvoiceEnabled,
    apiPopbillId, setApiPopbillId,
    apiPopbillAuthKey, setApiPopbillAuthKey,
    apiCardEnabled, setApiCardEnabled,
    apiCodefCardClientId, setApiCodefCardClientId,
    apiCodefCardClientSecret, setApiCodefCardClientSecret,
    apiBankEnabled, setApiBankEnabled,
    apiCodefBankClientId, setApiCodefBankClientId,
    apiCodefBankClientSecret, setApiCodefBankClientSecret,
    apiOcrEnabled, setApiOcrEnabled,
    apiOpenAiKey, setApiOpenAiKey,
    apiUpstageKey, setApiUpstageKey,
    apiGeminiKey, setApiGeminiKey,
    apiActiveOcrProvider, setApiActiveOcrProvider,
    isSavingGlobalApis, setIsSavingGlobalApis,
    isFetchingGlobalApis,
    handleSaveGlobalApis,
  }
}
