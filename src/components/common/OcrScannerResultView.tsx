'use client';

import React from 'react';
import { OcrResultData } from '@/app/api/external-apis/ocr/route';
import { SyncStatus } from '@/lib/external-apis/apiProxy';

interface OcrScannerResultViewProps {
  ocrData: OcrResultData;
  syncStatus: SyncStatus;
  onApply?: (data: OcrResultData) => void;
  t: {
    syncOk: string;
    syncDelayed: string;
    mockActive: string;
    vendor: string;
    amount: string;
    date: string;
    applyBtn: string;
  };
}

export function OcrScannerResultView({
  ocrData,
  syncStatus,
  onApply,
  t,
}: OcrScannerResultViewProps) {
  return (
    <div className="space-y-3 bg-slate-950/70 p-4 rounded-xl border border-slate-800">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-400 font-mono">OCR Engine Result</span>
        <span
          className={`px-2 py-0.5 rounded text-[10px] font-mono ${
            syncStatus === 'SYNCED'
              ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
              : 'bg-indigo-950 text-indigo-400 border border-indigo-800'
          }`}
        >
          {syncStatus === 'SYNCED' ? t.syncOk : syncStatus === 'DELAYED_FALLBACK' ? t.syncDelayed : t.mockActive}
        </span>
      </div>

      <div className="space-y-1.5 text-xs text-slate-200">
        <div className="flex justify-between border-b border-slate-800/80 pb-1">
          <span className="text-slate-400">{t.vendor}:</span>
          <span className="font-semibold text-blue-400">{ocrData.vendorName}</span>
        </div>
        <div className="flex justify-between border-b border-slate-800/80 pb-1">
          <span className="text-slate-400">{t.amount}:</span>
          <span className="font-semibold text-emerald-400">{ocrData.totalAmount?.toLocaleString()} 원</span>
        </div>
        <div className="flex justify-between pb-1">
          <span className="text-slate-400">{t.date}:</span>
          <span className="font-mono text-slate-300">{ocrData.date}</span>
        </div>
      </div>

      {onApply && (
        <button
          onClick={() => onApply(ocrData)}
          className="w-full py-2 bg-emerald-600 hover:bg-emerald-500 text-xs font-bold rounded-lg text-white transition-all mt-2"
        >
          {t.applyBtn}
        </button>
      )}
    </div>
  );
}
