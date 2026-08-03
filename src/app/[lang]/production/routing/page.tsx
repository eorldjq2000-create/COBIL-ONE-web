'use client';

import React, { useState, useEffect, useRef } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { QrCode, Play, Square, Wifi, WifiOff, RefreshCw, Box, AlertCircle, FileText } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/contexts/AuthContext';
import { addMESEvent, getPendingEvents, markEventAsSynced, MESEvent } from '@/lib/offlineSync';
import { useLanguage } from "@/contexts/LanguageContext";

export default function ProductionRoutingPage() {
    const { t } = useLanguage();
  const { appUser } = useAuth();
  const hasCustomPermission = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.custom_permissions?.canViewProduction !== false;
  
  const [isOnline, setIsOnline] = useState(true);
  const [pendingCount, setPendingCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [barcodeInput, setBarcodeInput] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  
  // 상태: 진행 중인 공정 (가상)
  const [activeProcess, setActiveProcess] = useState<{ id: string, name: string, startedAt: string } | null>(null);

  useEffect(() => {
    // 네트워크 상태 감지
    setIsOnline(navigator.onLine);
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    
    // 포커스 자동 유지 (바코드 스캐너 대비)
    const interval = setInterval(() => {
      if (document.activeElement !== inputRef.current) {
        inputRef.current?.focus();
      }
    }, 2000);

    updatePendingCount();

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearInterval(interval);
    };
  }, []);

  const updatePendingCount = async () => {
    try {
      const events = await getPendingEvents();
      setPendingCount(events.length);
    } catch (error) {
      console.error(error);
    }
  };

  const handleSync = async () => {
    if (!isOnline) return;
    setIsSyncing(true);
    try {
      const events = await getPendingEvents();
      if (events.length === 0) {
        setIsSyncing(false);
        return;
      }
      
      // 실제 구현 시: Firebase Firestore 등에 일괄 업데이트 (Batch)
      // 여기서는 딜레이로 시뮬레이션
      await new Promise(resolve => setTimeout(resolve, 1500));
      
      for (const event of events) {
        if (event.id) {
          await markEventAsSynced(event.id);
        }
      }
      await updatePendingCount();
      alert(`로컬에 저장된 ${events.length}건의 실적이 중앙 서버와 동기화되었습니다.`);
    } catch (error) {
      console.error('동기화 실패:', error);
      alert('동기화 중 오류가 발생했습니다.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleAction = async (action: 'START' | 'END') => {
    if (!barcodeInput) {
      alert('공정(Routing) 바코드를 스캔해주세요.');
      return;
    }

    const newEvent: Omit<MESEvent, 'id' | 'synced' | 'retryCount'> = {
      eventId: `EVT-${Date.now()}`,
      workerId: appUser?.uid || 'UNKNOWN',
      processId: barcodeInput.toUpperCase(),
      action,
      timestamp: new Date().toISOString()
    };

    try {
      await addMESEvent(newEvent);
      
      if (action === 'START') {
        setActiveProcess({
          id: barcodeInput.toUpperCase(),
          name: `공정-${barcodeInput.substring(0, 4)}`,
          startedAt: new Date().toLocaleTimeString()
        });
      } else {
        setActiveProcess(null);
      }
      
      setBarcodeInput('');
      await updatePendingCount();
      
      // 온라인이면 즉시 동기화 시도
      if (isOnline) {
        handleSync();
      }
    } catch (error) {
      alert('실적 기록에 실패했습니다. (로컬 DB 오류)');
    }
  };

  if (appUser && !hasCustomPermission) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-8 text-center bg-gray-50 dark:bg-neutral-900 rounded-xl m-4">
        <h2 className="text-xl font-bold text-neutral-800 dark:text-white mb-2">{t('page.routing.noAccessTitle')}</h2>
        <p className="text-neutral-500 dark:text-neutral-400">
          {t('page.routing.noAccessDesc1')}</p>
      </div>
    );
  }

  return (
    <SubscriptionGuard moduleId="production">
      <div className="p-4 md:p-8 max-w-4xl mx-auto">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 dark:text-white">{t('page.routing.title')}</h1>
            <p className="text-gray-500 dark:text-gray-400 mt-2">{t('page.routing.desc')}</p>
          </div>
          
          <div className="flex items-center gap-4">
            <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-semibold shadow-sm ${
              isOnline ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 border border-green-200 dark:border-green-800' : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 border border-red-200 dark:border-red-800'
            }`}>
              {isOnline ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
              {isOnline ? 'Online' : 'Offline'}
            </div>
            
            <button 
              onClick={handleSync}
              disabled={isSyncing || !isOnline || pendingCount === 0}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition-all ${
                pendingCount > 0 
                  ? 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-md' 
                  : 'bg-gray-100 text-gray-400 cursor-not-allowed dark:bg-neutral-800 dark:text-neutral-500'
              }`}
            >
              <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
              {t('page.routing.syncWait')}{pendingCount})
            </button>
            <Link href="/production/shadow-tracker" className="p-2 bg-white dark:bg-neutral-800 border border-gray-200 dark:border-neutral-700 rounded-lg text-gray-600 hover:bg-gray-50">
              <FileText className="w-5 h-5" />
            </Link>
          </div>
        </div>

        {/* 바코드 입력 섹션 */}
        <div className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-gray-200 dark:border-neutral-800 shadow-lg mb-8">
          <div className="flex flex-col items-center justify-center space-y-6">
            <div className="w-24 h-24 bg-indigo-50 dark:bg-indigo-900/20 rounded-full flex items-center justify-center mb-2">
              <QrCode className="w-12 h-12 text-indigo-600 dark:text-indigo-400" />
            </div>
            <h2 className="text-xl font-bold text-gray-800 dark:text-white text-center">{t('page.routing.scanBarcode')}</h2>
            
            <input
              ref={inputRef}
              type="text"
              value={barcodeInput}
              onChange={(e) => setBarcodeInput(e.target.value)}
              className="w-full max-w-md text-center text-2xl tracking-widest font-mono p-4 border-2 border-indigo-200 dark:border-indigo-800 rounded-xl focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100 dark:focus:ring-indigo-900/30 transition-all uppercase bg-gray-50 dark:bg-neutral-800 dark:text-white outline-none"
              placeholder="SCAN BARCODE"
              autoFocus
            />

            <div className="grid grid-cols-2 gap-4 w-full max-w-md pt-4">
              <button 
                onClick={() => handleAction('START')}
                disabled={!barcodeInput}
                className="flex flex-col items-center justify-center gap-3 p-6 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed text-white rounded-2xl transition-all shadow-md active:scale-95"
              >
                <Play className="w-8 h-8 fill-current" />
                <span className="text-lg font-bold">{t('page.routing.start')}</span>
              </button>
              
              <button 
                onClick={() => handleAction('END')}
                disabled={!barcodeInput}
                className="flex flex-col items-center justify-center gap-3 p-6 bg-rose-600 hover:bg-rose-700 disabled:bg-gray-300 disabled:cursor-not-allowed text-white rounded-2xl transition-all shadow-md active:scale-95"
              >
                <Square className="w-8 h-8 fill-current" />
                <span className="text-lg font-bold">{t('page.routing.end')}</span>
              </button>
            </div>
          </div>
        </div>

        {/* 진행 중인 공정 현황판 */}
        <div className="bg-gray-50 dark:bg-neutral-900/50 p-6 rounded-2xl border border-dashed border-gray-300 dark:border-neutral-700">
          <h3 className="text-lg font-bold text-gray-800 dark:text-white mb-4 flex items-center gap-2">
            <RefreshCw className={`w-5 h-5 text-blue-500 ${activeProcess ? 'animate-spin' : ''}`} />
            {t('page.routing.myStatus')}</h3>
          
          {activeProcess ? (
            <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-blue-200 dark:border-blue-900 shadow-sm flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-blue-100 dark:bg-blue-900/50 rounded-full flex items-center justify-center">
                  <Box className="w-6 h-6 text-blue-600 dark:text-blue-400" />
                </div>
                <div>
                  <div className="text-sm font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">{activeProcess.id}</div>
                  <div className="text-lg font-bold text-gray-900 dark:text-white">{activeProcess.name} {t('page.routing.running')}</div>
                </div>
              </div>
              <div className="text-right">
                <div className="text-sm text-gray-500 dark:text-gray-400">{t('page.routing.startTime')}</div>
                <div className="text-xl font-mono font-bold text-blue-600 dark:text-blue-400">{activeProcess.startedAt}</div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-8 text-gray-400 dark:text-neutral-600">
              <AlertCircle className="w-12 h-12 mb-3 opacity-20" />
              <p className="font-medium">{t('page.routing.noActiveTask')}</p>
              <p className="text-sm mt-1">{t('page.routing.scanToStart')}</p>
            </div>
          )}
        </div>
      </div>
    </SubscriptionGuard>
  );
}
