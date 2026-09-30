"use client";

import React, { useState } from 'react';
import { X, Trash2, AlertCircle, Edit3 } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { OfflineSyncEngine, PendingTransaction } from '@/lib/offline/OfflineSyncEngine';
import { toast } from 'sonner';
import OfflineItemEditModal from './OfflineItemEditModal';
import ModalPortal from '@/components/common/ModalPortal';

interface OfflineQueueModalProps {
  isOpen: boolean;
  onClose: () => void;
  onQueueUpdated: () => void;
}

export default function OfflineQueueModal({ isOpen, onClose, onQueueUpdated }: OfflineQueueModalProps) {
  const { t } = useLanguage();
  const [items, setItems] = useState<PendingTransaction[]>([]);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingItem, setEditingItem] = useState<PendingTransaction | null>(null);

  const refreshItems = () => {
    setItems(OfflineSyncEngine.getAllItems());
    onQueueUpdated();
  };

  React.useEffect(() => {
    if (isOpen) refreshItems();
  }, [isOpen]);

  if (!isOpen) return null;

  const handleDelete = (id: string) => {
    if (deletingId !== id) { setDeletingId(id); return; }
    OfflineSyncEngine.removeItem(id);
    refreshItems();
    toast.success(t('오프라인 항목이 삭제되었습니다.'));
    setDeletingId(null);
  };

  return (
    <>
      <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-[#121318] text-white rounded-3xl border border-white/10 p-6 space-y-4 shadow-2xl">
          <div className="flex justify-between items-center border-b border-white/10 pb-3">
            <h3 className="font-bold text-sm flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-400" />
              {t('오프라인 대기 항목 핀셋 관리')} ({items.length})
            </h3>
            <button onClick={onClose} aria-label={t('닫기')} className="p-1 text-neutral-400 hover:text-white"><X className="w-5 h-5" /></button>
          </div>

          <div className="max-h-80 overflow-y-auto space-y-2 pr-1 text-xs">
            {items.length === 0 ? (
              <div className="text-center py-8 text-neutral-500">{t('대기 중인 오프라인 항목이 없습니다.')}</div>
            ) : (
              items.map((item) => (
                <div key={item.id} className="p-3 bg-neutral-900 rounded-xl border border-white/10 flex items-center justify-between gap-2">
                  <div className="flex-1 overflow-hidden">
                    <div className="font-bold text-blue-400 truncate">{item.id}</div>
                    <div className="text-[11px] text-neutral-300 mt-0.5">{item.collectionName} | {JSON.stringify(item.docData).slice(0, 25)}...</div>
                  </div>

                  <div className="flex gap-1.5 shrink-0">
                    <button onClick={() => setEditingItem(item)} className="px-2.5 py-1.5 bg-neutral-800 text-blue-400 hover:bg-blue-500/20 rounded-lg font-bold text-[11px] flex items-center gap-1">
                      <Edit3 className="w-3 h-3" />{t('수정')}
                    </button>
                    <button onClick={() => handleDelete(item.id)} className={`px-2.5 py-1.5 rounded-lg font-bold text-[11px] transition-all flex items-center gap-1 ${deletingId === item.id ? 'bg-red-600 text-white animate-pulse' : 'bg-neutral-800 text-red-400 hover:bg-red-500/20'}`}>
                      <Trash2 className="w-3 h-3" />{deletingId === item.id ? t('확인') : t('삭제')}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
      </ModalPortal>

      <OfflineItemEditModal item={editingItem} onClose={() => setEditingItem(null)} onUpdated={refreshItems} />
    </>
  );
}
