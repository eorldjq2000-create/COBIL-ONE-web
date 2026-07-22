"use client"

import React from 'react'
import { Smartphone } from 'lucide-react'
import { useLanguage } from "@/contexts/LanguageContext";

interface GestureSettingsSectionProps {
  swipeSensitivity: string
  handleSaveSwipeSensitivity: (v: string) => void
  enableScrollSnap?: boolean
  handleToggleScrollSnap?: (v: boolean) => void
}

export default function GestureSettingsSection({
  swipeSensitivity,
  handleSaveSwipeSensitivity,
  enableScrollSnap = true,
  handleToggleScrollSnap
}: GestureSettingsSectionProps) {
    const { t } = useLanguage();
  return (
    <section className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
      <h2 className="text-xl font-bold mb-4 flex items-center gap-2 text-neutral-900 dark:text-white">
        <Smartphone className="w-5 h-5 text-neutral-600 dark:text-neutral-400" />
        {t('화면 및 기능 설정 (모바일 제스처)')}</h2>
      <div className="bg-neutral-50 dark:bg-neutral-950 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-8">
        <div>
          <label className="text-sm font-bold text-neutral-700 dark:text-neutral-300 block mb-2">{t('모바일 사이드바 스와이프 감도')}</label>
          <div className="grid grid-cols-3 gap-3 max-w-md">
            {[
              { value: "high", label: "높음 (민감)", desc: "작은 쓸기동작에도 작동" },
              { value: "medium", label: "보통 (기본)", desc: "일반적인 쓸기동작" },
              { value: "low", label: "낮음 (둔함)", desc: "크고 확실한 쓸기동작" }
            ].map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => handleSaveSwipeSensitivity(opt.value)}
                className={`p-3 rounded-xl border text-center transition-all ${
                  swipeSensitivity === opt.value
                    ? "border-blue-600 bg-blue-50/50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 font-bold"
                    : "border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100"
                }`}
              >
                <div className="text-sm">{opt.label}</div>
                <div className="text-[10px] opacity-75 mt-1 font-normal">{opt.desc}</div>
              </button>
            ))}
          </div>
          <p className="text-xs text-neutral-500 mt-3 leading-relaxed">
            {t('* 스마트폰 화면 왼쪽 가장자리를 터치해 오른쪽으로 쓸면 메뉴가 열리고, 왼쪽으로 쓸면 메뉴가 닫힙니다.')}</p>
        </div>

        <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800">
          <label className="text-sm font-bold text-neutral-700 dark:text-neutral-300 block mb-2 flex items-center justify-between">
            <span>{t('창고 대시보드 숏츠 스크롤 모드')}</span>
            <button
              onClick={() => handleToggleScrollSnap?.(!enableScrollSnap)}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${
                enableScrollSnap ? 'bg-blue-600' : 'bg-neutral-300 dark:bg-neutral-700'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  enableScrollSnap ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </label>
          <p className="text-xs text-neutral-500 mt-2 leading-relaxed">
            {t('* 켜기: 틱톡/릴스처럼 부드럽게 한 화면씩 넘어가는 스와이프 기능이 적용됩니다. (기본값)')}<br/>
            {t('* 끄기: 일반적인 웹사이트처럼 상하로 자유롭게 스크롤됩니다. 뚝뚝 끊기는 느낌이 싫으실 경우 꺼주세요.')}</p>
        </div>
      </div>
    </section>
  )
}
