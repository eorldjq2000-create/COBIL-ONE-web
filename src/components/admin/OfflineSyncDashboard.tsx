"use client";

import React, { useState, useEffect } from 'react';
import { RefreshCw, Wifi, WifiOff, Database, ListFilter, CheckCircle2 } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { OfflineSyncEngine } from '@/lib/offline/OfflineSyncEngine';
import { toast } from 'sonner';
import OfflineQueueModal from './modals/OfflineQueueModal';

export default function OfflineSyncDashboard() {
  const { t } = useLanguage();
  const [pendingCount, setPendingCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [syncSummary, setSyncSummary] = useState<Record<string, number> | null>(null);

  const updateStatus = () => {
    setPendingCount(OfflineSyncEngine.getPendingCount());
    setIsOnline(navigator.onLine);
  };

  useEffect(() => {
    updateStatus();
    window.addEventListener('online', updateStatus);
    window.addEventListener('offline', updateStatus);
    const interval = setInterval(updateStatus, 3000);
    return () => {
      window.removeEventListener('online', updateStatus);
      window.removeEventListener('offline', updateStatus);
      clearInterval(interval);
    };
  }, []);

  const handleForceSync = async () => {
    if (!navigator.onLine) return toast.error(t('인터넷이 연결되어 있지 않습니다.'));
    setSyncing(true);
    try {
      const res = await OfflineSyncEngine.processQueue();
      if (res.successCount > 0) {
        setSyncSummary(res.summary);
        toast.success(t(`${res.successCount}건의 오프라인 데이터가 서버로 동기화되었습니다.`));
      } else toast.info(t('동기화할 오프라인 데이터가 없습니다.'));
      updateStatus();
    } catch { toast.error(t('동기화 처리 중 오류가 발생했습니다.')); }
    finally { setSyncing(false); }
  };

  return (
    <>
      <div className="p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl shadow-sm space-y-4 font-jakarta">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-2xl"><Database className="w-5 h-5" /></div>
            <div>
              <h3 className="font-bold text-sm text-neutral-900 dark:text-white flex items-center gap-2">
                {t('오프라인 데이터 동기화 패널')}
                {pendingCount > 0 && <span className="px-2 py-0.5 bg-amber-500 text-white font-black text-[10px] rounded-full animate-bounce">{pendingCount}</span>}
              </h3>
              <p className="text-xs text-neutral-400 mt-0.5">{t('통신 음영 지역에서 저장된 트랜잭션 수동 복구')}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 px-3 py-1 bg-neutral-100 dark:bg-neutral-800 rounded-full text-xs font-bold">
            {isOnline ? <><Wifi className="w-3.5 h-3.5 text-emerald-500" /><span className="text-emerald-600 dark:text-emerald-400">{t('온라인')}</span></> : <><WifiOff className="w-3.5 h-3.5 text-amber-500" /><span className="text-amber-500">{t('오프라인')}</span></>}
          </div>
        </div>

        {syncSummary && (
          <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl text-xs text-emerald-300 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>{t('병합 요약: ')}{Object.entries(syncSummary).map(([k, v]) => `${k.split('/').pop()} ${v}건`).join(', ')} {t('성공')}</span>
            </div>
            <button onClick={() => setSyncSummary(null)} className="text-[11px] font-bold text-emerald-400 underline">{t('닫기')}</button>
          </div>
        )}

        <div className="p-4 bg-neutral-50 dark:bg-neutral-950 rounded-2xl border border-neutral-200/60 dark:border-neutral-800/80 flex items-center justify-between text-xs">
          <div>
            <div className="font-bold text-neutral-800 dark:text-neutral-200">{t('대기 트랜잭션 큐 수량')}</div>
            <div className="text-neutral-400 text-[11px] mt-0.5">{pendingCount > 0 ? t(`${pendingCount}개의 내역이 동기화 대기 중입니다.`) : t('모든 데이터가 서버와 완전히 동기화되었습니다.')}</div>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setIsModalOpen(true)} className="px-3 py-2 bg-neutral-200 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 font-bold rounded-xl flex items-center gap-1 hover:bg-neutral-300">
              <ListFilter className="w-3.5 h-3.5" />{t('목록 관리')}
            </button>
            <button onClick={handleForceSync} disabled={syncing || pendingCount === 0} className="px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white font-bold rounded-xl shadow-md flex items-center gap-1.5 transition-all">
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />{syncing ? t('동기화 중...') : t('일괄 동기화')}
            </button>
          </div>
        </div>
      </div>

      <OfflineQueueModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} onQueueUpdated={updateStatus} />
    </>
  );
}
