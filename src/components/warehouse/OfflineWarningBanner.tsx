"use client";

import React, { useEffect, useState } from 'react';
import { openDB } from 'idb';
import { useLanguage } from '@/contexts/LanguageContext';
import { AlertTriangle } from 'lucide-react';
import OfflineReviewModal from './OfflineReviewModal';

export default function OfflineWarningBanner() {
  const { t } = useLanguage();
  const [requiresReviewCount, setRequiresReviewCount] = useState(0);
  const [showModal, setShowModal] = useState(false);

  useEffect(() => {
    const checkOfflineQueue = async () => {
      try {
        const db = await openDB('cobil-one-pwa-db', 1);
        if (!db.objectStoreNames.contains('offlineQueue')) return;
        
        const tx = db.transaction('offlineQueue', 'readonly');
        const store = tx.objectStore('offlineQueue');
        const allItems = await store.getAll();
        
        const reviewItems = allItems.filter(item => item.requiresManualReview);
        setRequiresReviewCount(reviewItems.length);
      } catch (error) {
        console.error('Error checking offline queue:', error);
      }
    };
    
    checkOfflineQueue();
  }, []);

  if (requiresReviewCount === 0) return null;

  return (
    <div className="bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 p-4 rounded-xl flex flex-col sm:flex-row justify-between sm:items-center gap-4 mb-4 shadow-sm animate-in fade-in slide-in-from-top-4">
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
        <div>
          <h4 className="font-bold text-sm mb-1">{t('오프라인 데이터 동기화 경고')}</h4>
          <p className="text-xs opacity-90">
            {t('7일이 지난 오프라인 재고 기록이')} {requiresReviewCount}{t('건 있습니다. 확인 후 수동으로 동기화하거나 폐기해주세요.')}
          </p>
        </div>
      </div>
      <button 
        onClick={() => setShowModal(true)}
        className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg text-sm font-bold transition-colors whitespace-nowrap self-start sm:self-auto"
      >
        {t('수동 검토하기')}
      </button>

      {showModal && (
        <OfflineReviewModal onClose={() => setShowModal(false)} />
      )}
    </div>
  );
}
