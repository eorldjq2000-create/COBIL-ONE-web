"use client";

import React, { useState } from 'react';
import { X, Trash2, AlertCircle } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { OfflineSyncEngine, PendingTransaction } from '@/lib/offline/OfflineSyncEngine';
import { toast } from 'sonner';

interface OfflineQueueModalProps {
  isOpen: boolean;
  onClose: () => void;
  onQueueUpdated: () => void;
}

export default function OfflineQueueModal({ isOpen, onClose, onQueueUpdated }: OfflineQueueModalProps) {
  const { t } = useLanguage();
  const [items, setItems] = useState<PendingTransaction[]>([]);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  React.useEffect(() => {
    if (isOpen) setItems(OfflineSyncEngine.getAllItems());
  }, [isOpen]);

  if (!isOpen) return null;

  const handleDelete = (id: string) => {
    if (deletingId !== id) {
      setDeletingId(id); // 1회 차 confirm 상태 가드
      return;
    }

    // 2회 차 확증 시 실제 삭제 실행
    OfflineSyncEngine.removeItem(id);
    setItems(OfflineSyncEngine.getAllItems());
    onQueueUpdated();
    toast.success(t('오프라인 항목이 삭제되었습니다.'));
    setDeletingId(null);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#121318] text-white rounded-3xl border border-white/10 p-6 space-y-4 shadow-2xl">
        <div className="flex justify-between items-center border-b border-white/10 pb-3">
          <h3 className="font-bold text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-400" />
            {t('오프라인 대기 항목 핀셋 관리')} ({items.length})
          </h3>
          <button onClick={onClose} className="p-1 text-neutral-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>

        <div className="max-h-80 overflow-y-auto space-y-2 pr-1 text-xs">
          {items.length === 0 ? (
            <div className="text-center py-8 text-neutral-500">{t('대기 중인 오프라인 항목이 없습니다.')}</div>
          ) : (
            items.map((item) => (
              <div key={item.id} className="p-3 bg-neutral-900 rounded-xl border border-white/10 flex items-center justify-between gap-3">
                <div className="flex-1 overflow-hidden">
                  <div className="font-bold text-blue-400 truncate">{item.id}</div>
                  <div className="text-[11px] text-neutral-300 mt-0.5">{item.collectionName} | {JSON.stringify(item.docData).slice(0, 30)}...</div>
                </div>

                <button
                  onClick={() => handleDelete(item.id)}
                  className={`px-3 py-1.5 rounded-lg font-bold text-[11px] transition-all flex items-center gap-1 shrink-0 ${deletingId === item.id ? 'bg-red-600 text-white animate-pulse' : 'bg-neutral-800 text-red-400 hover:bg-red-500/20'}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {deletingId === item.id ? t('확인 삭제') : t('삭제')}
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
