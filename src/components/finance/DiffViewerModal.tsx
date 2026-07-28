"use client";
import React, { useState, useEffect } from "react";
import { X, Check, RefreshCw, AlertTriangle, Trash2 } from "lucide-react";
import { doc, getDoc, updateDoc, deleteDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";

interface DiffViewerModalProps {
  dlqItem: any;
  onClose: () => void;
  onResolved: () => void;
}

export default function DiffViewerModal({ dlqItem, onClose, onResolved }: DiffViewerModalProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [serverData, setServerData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function fetchServerData() {
      if (!appUser?.company_code || !dlqItem) return;
      try {
        const { collectionName, documentId } = dlqItem.original_action;
        // 문서를 찾을 수 없는 경우는 Create 액션일 수 있음
        if (documentId) {
          const docRef = doc(db, "Companies", appUser.company_code, collectionName, documentId);
          const snap = await getDoc(docRef);
          if (snap.exists()) {
            setServerData(snap.data());
          }
        }
      } catch (err) {
        console.error(err);
      } finally {
        setIsLoading(false);
      }
    }
    fetchServerData();
  }, [dlqItem, appUser]);

  const handleForceOverwrite = async () => {
    if (!appUser?.company_code) return;
    try {
      const { collectionName, documentId, data } = dlqItem.original_action;
      const docRef = doc(db, "Companies", appUser.company_code, collectionName, documentId);
      await updateDoc(docRef, data);
      
      // 마크 애즈 리졸브드
      const dlqRef = doc(db, "Companies", appUser.company_code, "System_DLQ", dlqItem.id);
      await updateDoc(dlqRef, { resolved: true });
      
      toast.success(t('데이터가 강제 덮어쓰기 되었습니다.'));
      onResolved();
    } catch (e: any) {
      toast.error(t('오류 발생') + ": " + e.message);
    }
  };

  const handleDiscard = async () => {
    if (!appUser?.company_code) return;
    try {
      const dlqRef = doc(db, "Companies", appUser.company_code, "System_DLQ", dlqItem.id);
      await updateDoc(dlqRef, { resolved: true });
      toast.success(t('보관함에서 삭제되었습니다.'));
      onResolved();
    } catch (e: any) {
      toast.error(t('오류 발생') + ": " + e.message);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-4xl flex flex-col max-h-[90vh]">
        
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-100 dark:border-neutral-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center text-red-600 dark:text-red-400">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-gray-900 dark:text-white">
                {t('전송 실패 보관함 (DLQ) 병합')}
              </h2>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                {t('오프라인 동기화 중 충돌이 발생했습니다. 내 로컬 기기의 데이터와 서버 데이터를 비교하세요.')}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 rounded-full hover:bg-gray-100 dark:hover:bg-neutral-800 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 bg-gray-50 dark:bg-neutral-950">
          <div className="mb-6 p-4 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-xl">
            <p className="text-sm font-semibold text-yellow-800 dark:text-yellow-400 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4" /> 
              {t('오류 원인')}: {dlqItem.error_reason}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 로컬 데이터 (내 기기) */}
            <div className="flex flex-col border border-indigo-200 dark:border-indigo-800 rounded-xl overflow-hidden bg-white dark:bg-neutral-900">
              <div className="bg-indigo-50 dark:bg-indigo-900/30 p-3 border-b border-indigo-200 dark:border-indigo-800 flex justify-between items-center">
                <span className="font-bold text-indigo-700 dark:text-indigo-400">{t('내 기기 데이터')} (Local)</span>
                <span className="text-xs text-indigo-500 bg-indigo-100 dark:bg-indigo-900/50 px-2 py-1 rounded-full">Pending</span>
              </div>
              <div className="p-4 overflow-x-auto text-sm font-mono text-gray-700 dark:text-gray-300">
                <pre>{JSON.stringify(dlqItem.original_action.data, null, 2)}</pre>
              </div>
            </div>

            {/* 서버 데이터 (최신) */}
            <div className="flex flex-col border border-emerald-200 dark:border-emerald-800 rounded-xl overflow-hidden bg-white dark:bg-neutral-900">
              <div className="bg-emerald-50 dark:bg-emerald-900/30 p-3 border-b border-emerald-200 dark:border-emerald-800 flex justify-between items-center">
                <span className="font-bold text-emerald-700 dark:text-emerald-400">{t('서버 최신 데이터')} (Server)</span>
                <span className="text-xs text-emerald-500 bg-emerald-100 dark:bg-emerald-900/50 px-2 py-1 rounded-full">Current</span>
              </div>
              <div className="p-4 overflow-x-auto text-sm font-mono text-gray-700 dark:text-gray-300">
                {isLoading ? (
                  <div className="flex items-center gap-2 text-gray-400"><RefreshCw className="w-4 h-4 animate-spin" /> 불러오는 중...</div>
                ) : serverData ? (
                  <pre>{JSON.stringify(serverData, null, 2)}</pre>
                ) : (
                  <div className="text-gray-400 italic">서버에 해당 문서가 존재하지 않습니다. (새로 생성됨)</div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-6 border-t border-gray-100 dark:border-neutral-800 flex flex-wrap justify-end gap-3 bg-white dark:bg-neutral-900">
          <button 
            onClick={handleDiscard}
            className="px-5 py-2.5 flex items-center gap-2 font-bold text-gray-700 bg-gray-100 hover:bg-gray-200 dark:text-gray-300 dark:bg-neutral-800 dark:hover:bg-neutral-700 rounded-xl transition"
          >
            <Trash2 className="w-4 h-4" />
            {t('내 기기 데이터 폐기')}
          </button>
          
          <button 
            onClick={handleForceOverwrite}
            className="px-5 py-2.5 flex items-center gap-2 font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition shadow-lg shadow-indigo-200 dark:shadow-none"
          >
            <Check className="w-4 h-4" />
            {t('내 기기 데이터로 덮어쓰기')}
          </button>
        </div>

      </div>
    </div>
  );
}
