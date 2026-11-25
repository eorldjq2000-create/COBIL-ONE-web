'use client';

import React, { useState } from 'react';
import { OcrResultData } from '@/app/api/external-apis/ocr/route';
import { SyncStatus } from '@/lib/external-apis/apiProxy';
import { apiFetch } from '@/lib/apiClient';
import { compressOcrImage } from '@/utils/ocrCompressor';
import { cleanAmount, sanitizeDate, sanitizeBusinessNumber } from '@/utils/ocrSanitizer';
import { OcrScannerResultView } from './OcrScannerResultView';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { isIntegrationEnabled, isLocalInstallMode } from '@/lib/local/localMode';

interface OcrDocumentScannerModalProps {
  lang?: string;
  onApply?: (data: OcrResultData) => void;
  onClose?: () => void;
}

export function OcrDocumentScannerModal({ lang = 'ko', onApply, onClose }: OcrDocumentScannerModalProps) {
  const { t } = useLanguage();
  const isOcrLocked = isLocalInstallMode() && !isIntegrationEnabled('ai_assistant');
  const [docType, setDocType] = useState<'TAX_INVOICE' | 'RECEIPT' | 'BUSINESS_CARD'>('RECEIPT');
  const [loading, setLoading] = useState(false);
  const [ocrData, setOcrData] = useState<OcrResultData | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('SYNCED');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const texts = {
    ko: {
      title: 'AI 문서 OCR 스캐너',
      selectType: '문서 서식 선택',
      typeReceipt: '영수증 / 경비',
      typeTax: '세금계산서',
      typeBiz: '명함 / 거래처',
      btnScan: 'AI 문서 스캔 실행',
      scanning: '문서 분석 중...',
      vendor: '상호 / 거래처',
      amount: '합계 금액',
      date: '발행 일자',
      applyBtn: 'ERP 필드 자동 기입',
      close: '닫기',
      syncOk: 'Clova AI 실시간 스캔',
      syncDelayed: '캐시 결과 반환',
      mockActive: 'Mock OCR 스캐너 동작',
    },
    en: {
      title: 'AI Document OCR Scanner',
      selectType: 'Select Document Type',
      typeReceipt: 'Receipt / Expense',
      typeTax: 'Tax Invoice',
      typeBiz: 'Business Card',
      btnScan: 'Run AI Scan',
      scanning: 'Analyzing...',
      vendor: 'Vendor Name',
      amount: 'Total Amount',
      date: 'Issue Date',
      applyBtn: 'Apply to ERP Fields',
      close: 'Close',
      syncOk: 'Clova AI Real-time Scanned',
      syncDelayed: 'Serving Cache',
      mockActive: 'Serving Mock OCR Scanner',
    },
  };

  const labels = lang === 'en' ? texts.en : texts.ko;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const compressed = await compressOcrImage(file, 1920, 0.85);
    setSelectedFile(compressed);
  };

  const handleRunOcr = async () => {
    if (isOcrLocked) {
      toast.info(t('local.integrations.firstLaunchLocked'));
      return;
    }
    setLoading(true);
    try {
      const targetFile = selectedFile;

      const res = await apiFetch('/api/external-apis/ocr', {
        method: 'POST',
        body: JSON.stringify({
          sample: true,
          documentType: docType,
          fileName: targetFile?.name,
          fileSize: targetFile?.size
        }),
      });
      if (res.status === 501) {
        const errJson = await res.json().catch(() => ({}));
        toast.error(errJson.message || '영수증 인식은 전표 화면의 OCR 스캔을 이용해 주세요.');
        return;
      }
      const json = await res.json();
      if (json.success && json.data) {
        // ocrSanitizer 적용
        const cleanedData: OcrResultData = {
          ...json.data,
          totalAmount: cleanAmount(json.data.totalAmount) ?? json.data.totalAmount,
          date: sanitizeDate(json.data.date) ?? json.data.date,
          businessNumber: sanitizeBusinessNumber(json.data.businessNumber) ?? json.data.businessNumber,
        };
        setOcrData(cleanedData);
        setSyncStatus(json.syncStatus);
      }
    } catch {
      setSyncStatus('MOCK_ACTIVE');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-6 bg-slate-900 border border-slate-700/80 rounded-2xl max-w-lg w-full text-slate-100 space-y-4 shadow-2xl backdrop-blur-xl">
      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
        <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
          <span>📷</span> {labels.title}
        </h3>
        {onClose && (
          <button onClick={onClose} className="text-slate-400 hover:text-white text-sm">
            ✕
          </button>
        )}
      </div>

      <div className="space-y-3">
        <label className="block text-xs text-slate-400 font-medium">{labels.selectType}</label>
        <div className="grid grid-cols-3 gap-2">
          <button
            onClick={() => setDocType('RECEIPT')}
            className={`py-2 px-3 text-xs rounded-lg border font-medium transition-all ${
              docType === 'RECEIPT'
                ? 'bg-blue-600 border-blue-500 text-white'
                : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
            }`}
          >
            {labels.typeReceipt}
          </button>
          <button
            onClick={() => setDocType('TAX_INVOICE')}
            className={`py-2 px-3 text-xs rounded-lg border font-medium transition-all ${
              docType === 'TAX_INVOICE'
                ? 'bg-blue-600 border-blue-500 text-white'
                : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
            }`}
          >
            {labels.typeTax}
          </button>
          <button
            onClick={() => setDocType('BUSINESS_CARD')}
            className={`py-2 px-3 text-xs rounded-lg border font-medium transition-all ${
              docType === 'BUSINESS_CARD'
                ? 'bg-blue-600 border-blue-500 text-white'
                : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
            }`}
          >
            {labels.typeBiz}
          </button>
        </div>

        {isOcrLocked ? (
          <div className="w-full py-2.5 px-3 bg-slate-800 border border-slate-700 text-xs font-semibold rounded-lg text-slate-300 text-center">
            {t('local.integrations.firstLaunchLocked')}
          </div>
        ) : (
          <button
            onClick={handleRunOcr}
            disabled={loading}
            className="w-full py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-xs font-bold rounded-lg text-white transition-all shadow-md disabled:opacity-50"
          >
            {loading ? labels.scanning : labels.btnScan}
          </button>
        )}
      </div>

      {ocrData && (
        <OcrScannerResultView
          ocrData={ocrData}
          syncStatus={syncStatus}
          onApply={onApply}
          t={labels}
        />
      )}
    </div>
  );
}
