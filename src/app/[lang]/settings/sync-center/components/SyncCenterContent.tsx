"use client";

import React from "react";
import { useOfflineSyncQueueContext } from "@/contexts/OfflineSyncQueueContext";
import { ArrowLeft, RefreshCw, Wifi, WifiOff } from "lucide-react";
import Link from "next/link";
import { useLanguage } from "@/contexts/LanguageContext";

export default function SyncCenterContent() {
  const { pendingQueue, pendingQueueCount, isOnline, flushQueue } = useOfflineSyncQueueContext();
  const { t } = useLanguage();

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center gap-4">
        <Link
          href="/settings"
          className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors"
        >
          <ArrowLeft className="w-5 h-5 text-neutral-600 dark:text-neutral-400" />
        </Link>
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">
          {t('동기화 센터')}
        </h1>
      </div>

      <div className="bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800 p-6 shadow-sm">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-lg font-semibold text-neutral-900 dark:text-white flex items-center gap-2">
              {t('네트워크 상태')}
              {isOnline ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-1 bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 rounded-full">
                  <Wifi className="w-3 h-3" /> {t('온라인')}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-1 bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 rounded-full">
                  <WifiOff className="w-3 h-3" /> {t('오프라인')}
                </span>
              )}
            </h2>
            <p className="text-sm text-neutral-500 mt-1">
              {t('오프라인 상태에서 생성된 데이터를 서버로 전송합니다.')}
            </p>
          </div>
          
          <button
            onClick={() => flushQueue()}
            disabled={!isOnline || pendingQueueCount === 0}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-neutral-300 dark:disabled:bg-neutral-800 disabled:text-neutral-500 text-white rounded-lg transition-colors text-sm font-medium"
          >
            <RefreshCw className="w-4 h-4" />
            {t('수동 동기화')}
          </button>
        </div>

        <div className="border-t border-neutral-200 dark:border-neutral-800 pt-6">
          <h3 className="text-sm font-medium text-neutral-900 dark:text-white mb-4">
            {t('미전송 데이터 대기열')} <span className="text-indigo-600 dark:text-indigo-400">({pendingQueueCount})</span>
          </h3>

          {pendingQueueCount === 0 ? (
            <div className="text-center py-10 bg-neutral-50 dark:bg-neutral-800/50 rounded-lg border border-dashed border-neutral-200 dark:border-neutral-700">
              <p className="text-neutral-500 text-sm">{t('현재 대기 중인 동기화 항목이 없습니다.')}</p>
            </div>
          ) : (
            <div className="space-y-3 max-h-[500px] overflow-y-auto pr-2">
              {pendingQueue.map((item, index) => (
                <div key={item.id || index} className="flex items-center justify-between p-4 bg-neutral-50 dark:bg-neutral-800/80 rounded-lg border border-neutral-200 dark:border-neutral-700">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-neutral-900 dark:text-white">
                        {item.type} <span className="text-neutral-400 font-normal">| {item.collectionName}</span>
                      </p>
                      {item.conflict && (
                        <span data-testid="conflict-badge" className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400 font-medium border border-amber-300 dark:border-amber-700">
                          {t('충돌 (409)')}
                        </span>
                      )}
                    </div>
                    {item.conflict && item.conflictError && (
                      <p className="text-xs text-amber-600 dark:text-amber-400 mt-0.5">
                        {item.conflictError}
                      </p>
                    )}
                    <p className="text-xs text-neutral-500 mt-1">
                      {new Date(item.timestamp).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
