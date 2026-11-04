"use client"

import React, { useState } from 'react'
import { KeyRound, Eye, EyeOff, Save, Loader2, Plus, Minus, Info } from 'lucide-react'

interface AdminApiKeysSectionProps {
  geminiKeys: string[]
  setGeminiKeys: (v: string[]) => void
  weatherKey: string
  setWeatherKey: (v: string) => void
  isSavingApiKeys: boolean
  handleSaveApiKeys: () => void
  storedGeminiKeyCount: number
  storedWeatherKeySaved: boolean
  clearGeminiKeys: () => void
}

export default function AdminApiKeysSection({
  geminiKeys,
  setGeminiKeys,
  weatherKey,
  setWeatherKey,
  isSavingApiKeys,
  handleSaveApiKeys,
  storedGeminiKeyCount,
  storedWeatherKeySaved,
  clearGeminiKeys,
}: AdminApiKeysSectionProps) {
  const [showGeminiIdx, setShowGeminiIdx] = useState<number | null>(null)
  const [showWeather, setShowWeather] = useState(false)

  const handleAddGeminiKey = () => {
    setGeminiKeys([...geminiKeys, ""])
  }

  const handleRemoveGeminiKey = (index: number) => {
    const newKeys = [...geminiKeys]
    newKeys.splice(index, 1)
    setGeminiKeys(newKeys)
    if (showGeminiIdx === index) setShowGeminiIdx(null)
  }

  const handleUpdateGeminiKey = (index: number, val: string) => {
    const newKeys = [...geminiKeys]
    newKeys[index] = val
    setGeminiKeys(newKeys)
  }

  return (
    <section className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2 text-neutral-900 dark:text-white">
            <KeyRound className="w-5 h-5 text-blue-500" />
            대시보드 API 관리
          </h2>
          <p className="text-sm text-neutral-500 mt-1">시스템에서 사용되는 외부 연동 API 키를 안전하게 보관합니다.</p>
        </div>
        <button
          onClick={handleSaveApiKeys}
          disabled={isSavingApiKeys}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold transition-colors disabled:opacity-50"
        >
          {isSavingApiKeys ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          저장하기
        </button>
      </div>

      <div className="space-y-8 max-w-2xl">
        {/* Gemini API Keys */}
        <div className="space-y-4 bg-neutral-50 dark:bg-neutral-800/30 p-4 rounded-xl border border-neutral-100 dark:border-neutral-800">
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="block text-sm font-bold text-neutral-700 dark:text-neutral-300">
                  Google Gemini API Key (다중 로드밸런싱)
                </h3>
                <span className="text-xs px-2 py-0.5 bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 rounded-full font-medium">
                  현재 저장된 키 {storedGeminiKeyCount}개
                </span>
              </div>
              <p className="text-xs text-neutral-500 mt-1">여러 키를 등록하면 서버가 알아서 순차적(Round-Robin)으로 분산 호출하여 과금을 방어합니다.</p>
            </div>
            <div className="flex items-center gap-2">
              {storedGeminiKeyCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(`저장된 제미나이 키 ${storedGeminiKeyCount}개를 모두 삭제하시겠습니까?`)) {
                      clearGeminiKeys()
                    }
                  }}
                  className="px-2.5 py-1.5 bg-red-100 hover:bg-red-200 text-red-700 dark:bg-red-950 dark:hover:bg-red-900 dark:text-red-300 rounded-lg text-xs font-bold transition-colors"
                >
                  저장된 키 {storedGeminiKeyCount}개 모두 삭제
                </button>
              )}
              <button
                onClick={handleAddGeminiKey}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-300 dark:hover:bg-neutral-700 rounded-lg text-xs font-bold transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                키 추가
              </button>
            </div>
          </div>

          {storedGeminiKeyCount > 0 && (
            <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl text-xs text-amber-800 dark:text-amber-200 font-medium">
              ⚠️ 새 키를 저장하면 저장된 {storedGeminiKeyCount}개가 모두 교체됩니다.
            </div>
          )}
          
          <div className="space-y-2">
            {geminiKeys.map((key, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <div className="relative flex-1">
                  <input
                    id={`gemini-key-${idx}`}
                    aria-label={`Google Gemini API Key #${idx + 1}`}
                    type={showGeminiIdx === idx ? "text" : "password"}
                    value={key}
                    onChange={(e) => handleUpdateGeminiKey(idx, e.target.value)}
                    placeholder={`AI-... (키 #${idx + 1})`}
                    className="w-full pl-4 pr-12 py-2.5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                  />
                  <button
                    type="button"
                    onClick={() => setShowGeminiIdx(showGeminiIdx === idx ? null : idx)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
                  >
                    {showGeminiIdx === idx ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveGeminiKey(idx)}
                  className="p-2.5 text-neutral-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-900/20 rounded-xl transition-colors"
                  title="삭제"
                >
                  <Minus className="w-4 h-4" />
                </button>
              </div>
            ))}
            {geminiKeys.length === 0 && (
              <div className="p-4 border border-dashed border-neutral-300 dark:border-neutral-700 rounded-xl flex items-center justify-center text-sm text-neutral-400 gap-2 bg-white dark:bg-neutral-900/50">
                <Info className="w-4 h-4" />
                <span>등록된 키가 없습니다. 고급 AI 모드가 점검 중 상태로 전환됩니다.</span>
              </div>
            )}
          </div>
        </div>

        {/* Weather API Key */}
        <div className="space-y-2 pl-4">
          <div className="flex items-center gap-2">
            <label htmlFor="weather-api-key" className="block text-sm font-bold text-neutral-700 dark:text-neutral-300">
              기상청 단기예보 (날씨) API Key
            </label>
            {storedWeatherKeySaved && (
              <span className="text-xs px-2 py-0.5 bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 rounded-full font-medium">
                저장됨
              </span>
            )}
          </div>
          <div className="relative">
            <input
              id="weather-api-key"
              type={showWeather ? "text" : "password"}
              value={weatherKey}
              onChange={(e) => setWeatherKey(e.target.value)}
              placeholder="인코딩된 일반 인증키 (Decoding) 입력"
              className="w-full pl-4 pr-12 py-2.5 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            />
            <button
              type="button"
              onClick={() => setShowWeather(!showWeather)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
            >
              {showWeather ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
