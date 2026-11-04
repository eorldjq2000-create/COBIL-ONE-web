"use client";

import React, { useState, useEffect } from 'react';
import { openDB } from 'idb';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import { Trash2, RefreshCw, X, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';

interface OfflineReviewModalProps {
  onClose: () => void;
}

export default function OfflineReviewModal({ onClose }: OfflineReviewModalProps) {
  const { t, formatCurrency } = useLanguage();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchItems = async () => {
    try {
      const db = await openDB('cobil-one-pwa-db', 1);
      if (!db.objectStoreNames.contains('offlineQueue')) return;
      const tx = db.transaction('offlineQueue', 'readonly');
      const store = tx.objectStore('offlineQueue');
      const allItems = await store.getAll();
      setItems(allItems.filter(i => i.requiresManualReview));
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchItems();
  }, []);

  const handleDiscard = async (id: number) => {
    try {
      const db = await openDB('cobil-one-pwa-db', 1);
      const tx = db.transaction('offlineQueue', 'readwrite');
      await tx.objectStore('offlineQueue').delete(id);
      await tx.done;
      setItems(prev => prev.filter(item => item.id !== id));
    } catch (error) {
      console.error('Discard error:', error);
      toast.error(t('오류가 발생했습니다.'));
    }
  };

interface OfflineQueueItemData {
  requestData?: {
    endpoint?: string;
    method?: string;
    body?: BodyInit | null;
  };
  [key: string]: unknown;
}

  const handleForceSync = async (id: number, data: OfflineQueueItemData) => {
    try {
      const idempotencyKey = 'offline_' + id + '_' + Date.now();
      
      // Send the idempotency key in headers
      if (data.requestData?.endpoint) {
        await fetch(data.requestData.endpoint, { 
          method: data.requestData.method || 'POST', 
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': idempotencyKey
          },
          body: data.requestData.body 
        });
      }
      
      const db = await openDB('cobil-one-pwa-db', 1);
      const tx = db.transaction('offlineQueue', 'readwrite');
      await tx.objectStore('offlineQueue').delete(id);
      await tx.done;
      
      setItems(prev => prev.filter(item => item.id !== id));
      toast.success(t('동기화 완료'));
    } catch (error) {
      console.error('Sync error:', error);
      toast.error(t('동기화 실패'));
    }
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-xl w-full max-w-lg overflow-hidden border border-gray-200 dark:border-neutral-800">
        <div className="p-4 border-b border-gray-100 dark:border-neutral-800 flex items-center justify-between">
          <h2 className="font-bold text-lg flex items-center gap-2 text-gray-900 dark:text-white">
            <AlertCircle className="w-5 h-5 text-red-500" />
            {t('오프라인 데이터 수동 검토')}
          </h2>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-full transition-colors">
            <X className="w-5 h-5 text-gray-500" />
          </button>
        </div>
        
        <div className="p-4 max-h-[60vh] overflow-y-auto space-y-3">
          {loading ? (
            <div className="text-center p-4 text-sm text-gray-500">{t('로딩 중...')}</div>
          ) : items.length === 0 ? (
            <div className="text-center p-8 text-sm text-gray-500">{t('검토할 데이터가 없습니다.')}</div>
          ) : (
            items.map((item) => (
              <div key={item.id} className="bg-gray-50 dark:bg-neutral-800/50 rounded-xl p-4 border border-gray-100 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="text-xs text-gray-500 mb-1">{new Date(item.timestamp).toLocaleString(undefined, { timeZone: 'Asia/Seoul' })}</div>
                  <div className="text-sm font-semibold text-gray-900 dark:text-white truncate">
                    {item.requestData?.endpoint || t('알 수 없는 엔드포인트')}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button 
                    onClick={() => handleDiscard(item.id)}
                    className="px-3 py-1.5 text-xs font-bold text-red-600 bg-red-100 hover:bg-red-200 dark:bg-red-900/30 dark:hover:bg-red-900/50 rounded-lg flex items-center gap-1 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {t('폐기')}
                  </button>
                  <button 
                    onClick={() => handleForceSync(item.id, item)}
                    className="px-3 py-1.5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg flex items-center gap-1 transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    {t('강제 동기화')}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
        
        <div className="p-4 bg-gray-50 dark:bg-neutral-800/50 border-t border-gray-100 dark:border-neutral-800 flex justify-end">
          <button onClick={onClose} className="px-4 py-2 text-sm font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-neutral-700 rounded-xl transition-colors">
            {t('닫기')}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
