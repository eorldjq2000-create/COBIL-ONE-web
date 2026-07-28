import React from 'react'
import { Building2, Info } from 'lucide-react'
import { useLanguage } from "@/contexts/LanguageContext"

interface DemoModeSectionProps {
  isDemoMode: boolean
  handleToggleDemoMode: (value: boolean) => void
}

export default function DemoModeSection({ isDemoMode, handleToggleDemoMode }: DemoModeSectionProps) {
  const { t } = useLanguage()

  return (
    <section className="bg-white/70 dark:bg-[#1a1a1a]/70 backdrop-blur-md rounded-[20px] p-6 shadow-sm border border-neutral-200/50 dark:border-neutral-800/50 transition-colors">
      <div className="flex items-center space-x-3 mb-6">
        <div className="p-2.5 bg-indigo-500/10 rounded-xl">
          <Building2 className="w-5 h-5 text-indigo-500" />
        </div>
        <h2 className="text-xl font-bold text-neutral-800 dark:text-neutral-100 tracking-tight">
          {t('투자 발표용 데모 모드 (Demo Mode)')}
        </h2>
      </div>

      <div className="space-y-4">
        <div className="flex items-center justify-between p-4 bg-indigo-500/5 dark:bg-indigo-500/10 rounded-2xl border border-indigo-500/10">
          <div className="flex flex-col space-y-1 pr-4">
            <span className="font-semibold text-neutral-800 dark:text-neutral-200">
              {t('가상 데이터 채우기')}
            </span>
            <span className="text-sm text-neutral-500 dark:text-neutral-400">
              {t('스위치를 켜면 PC와 모바일 화면에 가상의 데모 데이터가 채워집니다. 발표나 시연 시 유용합니다.')}
            </span>
          </div>
          <input 
            type="checkbox"
            checked={isDemoMode}
            onChange={(e) => handleToggleDemoMode(e.target.checked)}
            className="w-11 h-6 bg-neutral-200 dark:bg-neutral-700 rounded-full appearance-none cursor-pointer checked:bg-indigo-500 relative transition-colors duration-200 ease-in-out after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-transform after:duration-200 checked:after:translate-x-5"
          />
        </div>
        
        <div className="flex items-start space-x-2 text-xs text-neutral-500 dark:text-neutral-400 p-2">
          <Info className="w-4 h-4 shrink-0 mt-0.5 opacity-70" />
          <p>
            {t('데모 모드가 켜져 있더라도 사용자가 실제로 입력하거나 변경한 실데이터는 정상적으로 저장되며 시스템 무결성은 유지됩니다.')}
          </p>
        </div>
      </div>
    </section>
  )
}
