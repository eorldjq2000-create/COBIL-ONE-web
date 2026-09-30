"use client"

import React from 'react'
import { Smartphone, X, Share } from 'lucide-react'
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from '@/components/common/ModalPortal';

interface PwaInstallSectionProps {
  isInstallModalOpen: boolean
  setIsInstallModalOpen: (v: boolean) => void
  handleInstallClick: () => void
}

export default function PwaInstallSection({
  isInstallModalOpen,
  setIsInstallModalOpen,
  handleInstallClick
}: PwaInstallSectionProps) {
    const { t } = useLanguage();
  return (
    <section className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
      <h2 className="text-xl font-bold mb-4 flex items-center gap-2 text-neutral-900 dark:text-white">
        <Smartphone className="w-5 h-5 text-blue-500" />
        {t('앱 설치 (PWA)')}</h2>
      <div className="bg-neutral-50 dark:bg-neutral-950 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 flex flex-col md:flex-row gap-6 items-center justify-between">
        <div>
          <h3 className="font-bold text-neutral-900 dark:text-white mb-1">{t('코빌원 바탕화면 앱 설치')}</h3>
          <p className="text-neutral-500 dark:text-neutral-400 text-sm">
            {t('웹 브라우저 접속 없이 바탕화면 아이콘을 통해 빠르고 쾌적하게 코빌원을 실행하세요.')}<br/>
            {t('설치 버튼이 동작하지 않는다면 브라우저 설정 메뉴의')}<strong>{t('[앱 설치]')}</strong> {t('또는')}<strong>{t('[홈 화면에 추가]')}</strong>{t('를 눌러주세요.')}</p>
        </div>
        <button 
          onClick={() => setIsInstallModalOpen(true)}
          className="w-full md:w-auto whitespace-nowrap px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl transition-colors flex items-center justify-center gap-2 shadow-sm"
        >
          <Smartphone className="w-5 h-5" />
          {t('앱 설치 안내 보기')}</button>
      </div>

      {/* PWA App Install Guide Modal */}
      {isInstallModalOpen && (
        <ModalPortal>
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-neutral-900 w-full max-w-lg rounded-2xl shadow-xl flex flex-col max-h-[90vh] overflow-hidden border border-neutral-200 dark:border-neutral-800">
            <div className="flex items-center justify-between p-4 border-b border-neutral-200 dark:border-neutral-800 shrink-0">
              <h3 className="text-xl font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                <Smartphone className="w-6 h-6 text-blue-500" />
                {t('앱 설치 방법 안내')}</h3>
              <button 
                onClick={() => setIsInstallModalOpen(false)}
                className="p-2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 rounded-full transition-colors bg-neutral-100 dark:bg-neutral-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="p-6 overflow-y-auto space-y-6">
              <div className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-xl border border-blue-100 dark:border-blue-900/30">
                <p className="text-sm text-blue-800 dark:text-blue-300 font-medium">
                  {t('코빌원을 바탕화면에 설치하면 웹 브라우저를 열 필요 없이 진짜 앱처럼 빠르고 쾌적하게 사용하실 수 있습니다!')}</p>
                <button 
                  onClick={handleInstallClick}
                  className="mt-4 w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg transition-colors flex items-center justify-center gap-2"
                >
                  <Smartphone className="w-5 h-5" />
                  {t('스마트 설치 시도해보기')}</button>
                <p className="text-xs text-center text-blue-600/70 dark:text-blue-400/70 mt-2">
                  {t('(기기에 따라 자동 설치가 지원되지 않을 수 있습니다. 그럴 경우 아래 수동 안내를 따라주세요.)')}</p>
              </div>

              <div className="space-y-4">
                <h4 className="font-bold text-neutral-900 dark:text-white border-b border-neutral-200 dark:border-neutral-800 pb-2">
                  {t('🍎 아이폰 (Safari) 수동 설치')}</h4>
                <ol className="list-decimal pl-5 space-y-2 text-neutral-600 dark:text-neutral-400 text-sm">
                  <li>{t('아이폰 기본 브라우저인')}<strong>Safari</strong>{t('로 접속해주세요. (카카오톡 브라우저 불가)')}</li>
                  <li>{t('화면 하단 중앙의')}<strong>{t('[공유]')}</strong> {t('아이콘(네모 위로 화살표')}<Share className="w-4 h-4 inline" />{t(')을 누릅니다.')}</li>
                  <li>{t('메뉴를 살짝 위로 올려')}<strong>{t('[홈 화면에 추가]')}</strong> {t('버튼을 찾아 누릅니다.')}</li>
                  <li>{t('우측 상단의')}<strong>{t('[추가]')}</strong>{t('를 누르면 바탕화면에 코빌원 아이콘이 생성됩니다!')}</li>
                </ol>
              </div>

              <div className="space-y-4">
                <h4 className="font-bold text-neutral-900 dark:text-white border-b border-neutral-200 dark:border-neutral-800 pb-2">
                  {t('🤖 안드로이드 (Chrome) 수동 설치')}</h4>
                <ol className="list-decimal pl-5 space-y-2 text-neutral-600 dark:text-neutral-400 text-sm">
                  <li>{t('스마트폰 기본 브라우저인')}<strong>Chrome</strong>{t('으로 접속해주세요.')}</li>
                  <li>{t('브라우저 우측 상단의')}<strong>{t('[점 3개 메뉴]')}</strong>{t('를 누릅니다.')}</li>
                  <li>{t('메뉴에서')}<strong>{t('[앱 설치]')}</strong> {t('또는')}<strong>{t('[홈 화면에 추가]')}</strong>{t('를 누릅니다.')}</li>
                  <li>{t('설치를 확인하면 바탕화면에 코빌원 아이콘이 생성됩니다!')}</li>
                </ol>
              </div>
            </div>
            <div className="p-4 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 shrink-0">
               <button 
                  onClick={() => setIsInstallModalOpen(false)}
                  className="w-full py-3 bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 font-bold rounded-xl transition-colors"
                >
                  {t('닫기')}</button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}
    </section>
  )
}
