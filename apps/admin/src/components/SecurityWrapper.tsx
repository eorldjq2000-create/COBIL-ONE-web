"use client"

import { useEffect } from 'react';

export default function SecurityWrapper({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    // 1. 마우스 우클릭 금지
    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    // 2. 개발자 도구 (F12) 및 주요 단축키 차단
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'F12' ||
        (e.ctrlKey && e.shiftKey && (e.key === 'I' || e.key === 'i')) ||
        (e.ctrlKey && e.shiftKey && (e.key === 'J' || e.key === 'j')) ||
        (e.ctrlKey && e.shiftKey && (e.key === 'C' || e.key === 'c')) ||
        (e.ctrlKey && (e.key === 'U' || e.key === 'u'))
      ) {
        e.preventDefault();
      }
    };

    // 3. 텍스트 드래그 및 복사 금지
    const handleSelectStart = (e: Event) => {
      // input이나 textarea 입력창에서는 드래그를 허용해야 함
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') {
        return;
      }
      e.preventDefault();
    };
    
    const handleCopy = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') {
        return;
      }
      e.preventDefault();
    };

    // 4. PWA Service Worker 등록
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(err => {
        console.log('SW registration failed: ', err);
      });
    }

    // 5. 전역 PWA 설치 이벤트 캡처 (React 라우팅 이동 시 유실 방지)
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      (window as Window & { deferredPrompt?: Event }).deferredPrompt = e;
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    // 임시 해제 (개발 모드 오픈 요청)
    // document.addEventListener('contextmenu', handleContextMenu);
    // document.addEventListener('keydown', handleKeyDown);
    // document.addEventListener('selectstart', handleSelectStart);
    // document.addEventListener('copy', handleCopy);

    return () => {
      // document.removeEventListener('contextmenu', handleContextMenu);
      // document.removeEventListener('keydown', handleKeyDown);
      // document.removeEventListener('selectstart', handleSelectStart);
      // document.removeEventListener('copy', handleCopy);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  return <>{children}</>;
}
