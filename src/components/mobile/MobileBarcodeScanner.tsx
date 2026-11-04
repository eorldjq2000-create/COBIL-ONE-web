"use client";

import React from 'react';
import { X, Zap, ZapOff, Camera } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useMobileBarcodeScanner } from './scanner/useMobileBarcodeScanner';
import ModalPortal from '@/components/common/ModalPortal';

interface MobileBarcodeScannerProps {
  isOpen: boolean;
  onClose: () => void;
  onScanSuccess: (code: string) => void;
}

export default function MobileBarcodeScanner({ isOpen, onClose, onScanSuccess }: MobileBarcodeScannerProps) {
  const { t } = useLanguage();
  const { torchAvailable, torchOn, errorMsg, stopScanner, toggleTorch } = useMobileBarcodeScanner({
    isOpen,
    onClose,
    onScanSuccess,
  });

  if (!isOpen) return null;

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[60] bg-black/90 flex flex-col items-center justify-between p-4 md:hidden">
      <style>{`
        #mobile-reader { width: 100% !important; height: 100% !important; border: none !important; }
        #mobile-reader video { width: 100% !important; height: 100% !important; object-fit: cover !important; }
        #mobile-reader img { display: none !important; }
      `}</style>

      {/* Header */}
      <div className="w-full flex justify-between items-center z-10 pt-2 px-2">
        <h2 className="text-white font-bold text-sm flex items-center gap-2">
          <Camera className="w-4 h-4 text-blue-400" />
          {t('산업용 바코드/QR/DataMatrix 스캐너')}
        </h2>
        <div className="flex items-center gap-2">
          {torchAvailable && (
            <button
              type="button"
              onClick={toggleTorch}
              className={`p-2.5 rounded-full transition-colors ${torchOn ? 'bg-amber-400 text-black' : 'bg-white dark:bg-neutral-950/10 text-white'}`}
            >
              {torchOn ? <Zap className="w-5 h-5" /> : <ZapOff className="w-5 h-5" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              stopScanner();
              onClose();
            }}
            className="p-2.5 bg-white dark:bg-neutral-950/10 text-white rounded-full hover:bg-white dark:bg-neutral-950/20 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Viewfinder Container */}
      <div className="relative w-full max-w-sm aspect-square my-auto rounded-3xl overflow-hidden border-2 border-blue-500/50 shadow-2xl flex items-center justify-center bg-neutral-900">
        {errorMsg ? (
          <div className="p-6 text-center text-red-400 text-xs">{errorMsg}</div>
        ) : (
          <>
            <div id="mobile-reader" className="w-full h-full" />
            <div className="absolute inset-8 border-2 border-dashed border-blue-400/80 rounded-2xl pointer-events-none flex items-center justify-center z-10">
              <div className="w-full h-0.5 bg-red-500/80 shadow-[0_0_8px_rgba(239,68,68,0.8)] animate-pulse" />
            </div>
          </>
        )}
      </div>

      {/* Footer Info */}
      <div className="w-full max-w-sm bg-neutral-900/80 border border-white/10 p-3 rounded-2xl flex flex-col items-center gap-2 text-center text-xs text-neutral-300">
        <span className="text-[10px] text-blue-400 font-bold">{t('지원 포맷: QR, EAN-13, DataMatrix, PDF417, Code128')}</span>
      </div>
    </div>
    </ModalPortal>
  );
}
