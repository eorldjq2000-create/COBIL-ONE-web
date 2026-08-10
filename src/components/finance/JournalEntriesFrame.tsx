"use client";

import React, { useState } from 'react';
import { Receipt, Upload, Info } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { hasPermission } from "@/utils/permissions";
import { useJournalEntries } from "@/hooks/finance/useJournalEntries";
import JournalEntriesTable from "./journal/JournalEntriesTable";
import JournalEntryImageModal from "./journal/JournalEntryImageModal";
import JournalEntryExtensionModal from "./journal/JournalEntryExtensionModal";

import { OcrDocumentScannerModal } from '@/components/common/OcrDocumentScannerModal';
import { Camera } from 'lucide-react';
import { toast } from 'sonner';
import { auth } from '@/lib/firebase';

export default function JournalEntriesFrame() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const hasWritePermission = hasPermission(appUser, 'canWriteFinance');
  const { entries, isUploading, handleFileUpload, handleStatusChange } = useJournalEntries();
  
  const [viewImage, setViewImage] = useState<string | null>(null);
  const [showExtensionModal, setShowExtensionModal] = useState(false);
  const [showOcrModal, setShowOcrModal] = useState(false);
  const [authToken, setAuthToken] = useState<string>('');

  React.useEffect(() => {
    import('@/lib/firebase').then(({ auth }) => {
      auth.currentUser?.getIdToken().then(setAuthToken);
    });
  }, []);

  const handleBulkExtension = async (count: number) => {
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch("/api/finance/journal/extend", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`,
        },
        body: JSON.stringify({ count }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t('보관 기한 연장에 실패했습니다.'));
      }
      toast.success(data.message || t('보관 기한 연장이 완료되었습니다.'));
      setShowExtensionModal(false);
    } catch (err: any) {
      toast.error(err.message || t('보관 기한 연장 중 오류가 발생했습니다.'));
    }
  };

  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-3xl p-6 shadow-sm space-y-6">
      {showOcrModal && (
        <OcrDocumentScannerModal
          onClose={() => setShowOcrModal(false)}
          onApply={async (scannedData) => {
            setShowOcrModal(false);
            if (!appUser?.company_code) return;
            try {
              const token = await auth.currentUser?.getIdToken();
              const idempotencyKey = crypto.randomUUID();
              const res = await fetch("/api/finance/journal/ocr-submit", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  "Authorization": `Bearer ${token}`,
                  "Idempotency-Key": idempotencyKey,
                },
                body: JSON.stringify({
                  company_code: appUser.company_code,
                  vendorName: scannedData.vendorName || "미상호",
                  totalAmount: scannedData.totalAmount || 0,
                  date: scannedData.date || new Date().toISOString().slice(0, 10),
                  rawText: scannedData.rawText || "",
                }),
              });
              if (res.ok) {
                toast.success(t("OCR 스캔 데이터가 일반전표에 성공적으로 자동 반영되었습니다."));
              } else {
                const errData = await res.json().catch(() => ({}));
                toast.error(errData.error || t("OCR 전표 자동 생성 중 오류가 발생했습니다."));
              }
            } catch (err) {
              console.error(err);
              toast.error(t("OCR 전표 반영 실패"));
            }
          }}
        />
      )}
      
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-black text-neutral-900 dark:text-white flex items-center gap-2">
            <Receipt className="w-6 h-6 text-amber-500" />
            {t('일반전표 관리 & 차변/대변 검인')}
          </h3>
          <p className="text-xs text-neutral-400 mt-1 flex items-center gap-1">
            <Info className="w-4 h-4" />
            {t('국세기본법 제85조의3에 의거하여 전자증빙 영수증은 5년간 보존 의무가 있습니다.')}
          </p>
        </div>
        
        <div className="flex items-center gap-3">
          <button 
            disabled={!hasWritePermission}
            onClick={() => setShowOcrModal(true)}
            className="px-4 py-2 text-sm font-bold bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400 border border-amber-200 dark:border-amber-800 rounded-lg hover:bg-amber-100 transition disabled:opacity-50 flex items-center gap-1.5"
          >
            <Camera className="w-4 h-4" /> {t('📷 AI 영수증/카드 OCR 스캔')}
          </button>

          <button 
            disabled={!hasWritePermission}
            onClick={() => setShowExtensionModal(true)}
            className="px-4 py-2 text-sm font-bold bg-indigo-50 text-indigo-600 dark:bg-indigo-900/30 dark:text-indigo-400 rounded-lg hover:bg-indigo-100 transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {t('보관 기한 연장 (할인)')}
          </button>
          
          <div className="flex items-center gap-2">
            <label className={`relative flex items-center gap-2 px-4 py-2 text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition ${isUploading || !hasWritePermission ? 'opacity-50 pointer-events-none' : 'cursor-pointer'}`}>
              <Upload className="w-4 h-4" />
              {isUploading 
                ? t('서버 AI 분석 중...')
                : t('영수증 스캔 (AI)')}
              <input type="file" accept="image/*" className="hidden" disabled={!hasWritePermission} onChange={handleFileUpload} />
            </label>
            <div className="group relative">
              <Info className="w-4 h-4 text-gray-400 cursor-help" />
              <div className="absolute right-0 top-full mt-2 w-64 p-2 bg-gray-900 text-white text-xs rounded-lg opacity-0 group-hover:opacity-100 transition pointer-events-none z-10 shadow-lg">
                {t('영수증을 스캔하면 AI가 금액, 상호명 등을 추출합니다. (10 토큰 차감)')}
              </div>
            </div>
          </div>
        </div>
      </div>

      <JournalEntriesTable 
        entries={entries} 
        onStatusChange={handleStatusChange} 
        onViewImage={setViewImage} 
        authToken={authToken}
      />

      {viewImage && (
        <JournalEntryImageModal 
          viewImage={viewImage} 
          onClose={() => setViewImage(null)} 
        />
      )}
      
      {showExtensionModal && (
        <JournalEntryExtensionModal 
          onClose={() => setShowExtensionModal(false)}
          onConfirm={handleBulkExtension}
        />
      )}
    </div>
  );
}
