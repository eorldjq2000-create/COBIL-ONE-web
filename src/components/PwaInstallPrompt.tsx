"use client";

import { useEffect, useState } from 'react';
import { Share, PlusSquare, X } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

export default function PwaInstallPrompt() {
  const [showPrompt, setShowPrompt] = useState(false);
  const { t } = useLanguage();

  useEffect(() => {
    // Only run on client
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return;

    // Check if the device is iOS or iPadOS (including MacIntel heuristic)
    const isIos = /iphone|ipad|ipod/.test(navigator.userAgent.toLowerCase()) || 
                  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    
    // Check if running in standalone mode (PWA installed)
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || (window.navigator as any).standalone === true;

    // Show prompt if on iOS and NOT installed
    if (isIos && !isStandalone) {
      // Also check if they explicitly dismissed it recently
      const dismissedUntil = localStorage.getItem('cobil_pwa_prompt_dismissed_until');
      if (!dismissedUntil || Date.now() > parseInt(dismissedUntil, 10)) {
        // Small delay to ensure smooth entry
        const timer = setTimeout(() => setShowPrompt(true), 1500);
        return () => clearTimeout(timer);
      }
    }
  }, []);

  if (!showPrompt) return null;

  return (
    <div className="fixed bottom-0 inset-x-0 z-[100] pb-safe px-4 pt-4 pb-6 bg-gray-900/95 backdrop-blur-xl border-t border-white/10 shadow-2xl animate-in slide-in-from-bottom-full duration-500">
      <div className="flex items-start gap-4">
        <div className="flex-1">
          <h3 className="text-white font-medium mb-1">{t('pwa.installTitle') || '앱 설치하고 알림 받기'}</h3>
          <p className="text-gray-400 text-sm leading-relaxed mb-3">
            {t('pwa.installDesc') || 'iOS 정책상 홈 화면에 앱을 추가해야 100% 무료 푸시 알림을 받을 수 있습니다.'}
          </p>
          <div className="flex items-center gap-2 text-sm text-gray-300 bg-white dark:bg-neutral-950/5 p-2 rounded-lg inline-flex">
            <span>{t('pwa.step1') || '하단의'}</span>
            <Share className="w-4 h-4 text-blue-400" />
            <span>{t('pwa.step2') || '누르고'}</span>
            <PlusSquare className="w-4 h-4 text-blue-400" />
            <span className="font-medium text-white">{t('pwa.step3') || '홈 화면에 추가'}</span>
          </div>
        </div>
        <button 
          onClick={() => {
            setShowPrompt(false);
            const sevenDaysLater = Date.now() + 7 * 24 * 60 * 60 * 1000;
            localStorage.setItem('cobil_pwa_prompt_dismissed_until', sevenDaysLater.toString());
          }}
          className="p-2 -mr-2 text-gray-400 hover:text-white bg-white dark:bg-neutral-950/5 rounded-full"
        >
          <X className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}
