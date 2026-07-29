"use client";
import React, { useState, useEffect } from "react";
import { X, Check, RefreshCw, AlertTriangle, Trash2 } from "lucide-react";
import { doc, getDoc } from "firebase/firestore";
import { db, auth } from "@/lib/firebase";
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
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error("로그인이 필요합니다.");
      
      const idempotencyKey = crypto.randomUUID();
      const res = await fetch("/api/system/dlq/resolve", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          companyCode: appUser.company_code,
          dlqItemId: dlqItem.id,
          originalAction: dlqItem.original_action,
          idempotencyKey
        })
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || 'API Error');
      }
      
      toast.success(t('데이터가 강제 덮어쓰기 되었습니다.'));
      onResolved();
    } catch (e: any) {
      toast.error(t('오류 발생') + ": " + e.message);
    }
  };

  const handleDiscard = async () => {
    if (!appUser?.company_code) return;
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error("로그인이 필요합니다.");
      
      const idempotencyKey = crypto.randomUUID();
      const res = await fetch("/api/system/dlq/resolve", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          companyCode: appUser.company_code,
          dlqItemId: dlqItem.id,
          discard: true,
          idempotencyKey
        })
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || 'API Error');
      }

      toast.success(t('보관함에서 삭제되었습니다.'));
      onResolved();
    } catch (e: any) {
      toast.error(t('오류 발생') + ": " + e.message);
    }
  };

  const localData = dlqItem.original_action?.data || {};
  const allKeys = Array.from(new Set([...Object.keys(localData), ...Object.keys(serverData || {})])).sort();

  const renderValue = (val: any) => {
    if (val === undefined || val === null) return <span className="text-gray-400 italic">null</span>;
    if (typeof val === 'object') return JSON.stringify(val);
    return String(val);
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

          <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="bg-gray-50 dark:bg-neutral-800/50 border-b border-gray-200 dark:border-neutral-800">
                    <th className="px-4 py-3 font-semibold text-gray-700 dark:text-gray-300 w-1/4">{t('필드명 (항목)')}</th>
                    <th className="px-4 py-3 font-semibold text-indigo-700 dark:text-indigo-400 w-3/8">
                      <div className="flex items-center gap-2">
                        {t('내 기기 데이터')} <span className="text-[10px] bg-indigo-100 dark:bg-indigo-900/50 px-1.5 py-0.5 rounded-full text-indigo-600 dark:text-indigo-300">Local</span>
                      </div>
                    </th>
                    <th className="px-4 py-3 font-semibold text-emerald-700 dark:text-emerald-400 w-3/8">
                      <div className="flex items-center gap-2">
                        {t('서버 최신 데이터')} <span className="text-[10px] bg-emerald-100 dark:bg-emerald-900/50 px-1.5 py-0.5 rounded-full text-emerald-600 dark:text-emerald-300">Server</span>
                      </div>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-neutral-800">
                  {isLoading ? (
                    <tr>
                      <td colSpan={3} className="px-4 py-8 text-center text-gray-500">
                        <div className="flex items-center justify-center gap-2">
                          <RefreshCw className="w-4 h-4 animate-spin" /> {t('불러오는 중...')}
                        </div>
                      </td>
                    </tr>
                  ) : (
                    allKeys.map(key => {
                      const localVal = localData[key];
                      const serverVal = serverData ? serverData[key] : undefined;
                      
                      // 객체인 경우 문자열로 변환 후 비교
                      const localStr = typeof localVal === 'object' && localVal !== null ? JSON.stringify(localVal) : String(localVal);
                      const serverStr = typeof serverVal === 'object' && serverVal !== null ? JSON.stringify(serverVal) : String(serverVal);
                      
                      const isDiff = localVal !== undefined && serverVal !== undefined && localStr !== serverStr;
                      
                      return (
                        <tr key={key} className={`transition-colors ${isDiff ? 'bg-red-50/50 dark:bg-red-900/10' : 'hover:bg-gray-50 dark:hover:bg-neutral-800/30'}`}>
                          <td className="px-4 py-3 font-mono text-xs text-gray-600 dark:text-gray-400">{key}</td>
                          <td className={`px-4 py-3 break-all ${isDiff ? 'font-bold text-red-600 dark:text-red-400' : 'text-gray-700 dark:text-gray-300'}`}>
                            {renderValue(localVal)}
                          </td>
                          <td className={`px-4 py-3 break-all ${isDiff ? 'font-bold text-emerald-600 dark:text-emerald-400' : 'text-gray-700 dark:text-gray-300'}`}>
                            {renderValue(serverVal)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                  {!isLoading && !serverData && (
                    <tr>
                      <td colSpan={3} className="px-4 py-4 text-center text-sm text-gray-400 italic">
                        {t('서버에 해당 문서가 존재하지 않습니다. (새로 생성됨)')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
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
