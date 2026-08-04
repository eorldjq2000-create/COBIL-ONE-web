"use client";

import React, { useEffect, useRef, useState } from 'react';
import { X, Zap, ZapOff, Camera } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

interface MobileBarcodeScannerProps {
  isOpen: boolean;
  onClose: () => void;
  onScanSuccess: (code: string) => void;
}

export default function MobileBarcodeScanner({ isOpen, onClose, onScanSuccess }: MobileBarcodeScannerProps) {
  const { t } = useLanguage();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const scanCooldownRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return stopCamera();
    startCamera();
    return () => stopCamera();
  }, [isOpen]);

  const startCamera = async () => {
    setErrorMsg(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }
      });
      streamRef.current = stream;
      if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play(); }

      const track = stream.getVideoTracks()[0];
      if (track && track.getCapabilities && 'torch' in track.getCapabilities()) {
        setTorchAvailable(true);
      }
    } catch (err: any) {
      setErrorMsg(t('카메라에 접근할 수 없습니다. 권한을 확인해주세요.'));
    }
  };

  const stopCamera = () => {
    if (streamRef.current) { streamRef.current.getTracks().forEach(t => t.stop()); streamRef.current = null; }
    setTorchOn(false);
    setTorchAvailable(false);
  };

  const toggleTorch = async () => {
    if (!streamRef.current || !torchAvailable) return;
    const track = streamRef.current.getVideoTracks()[0];
    if (track) {
      try {
        await (track as any).applyConstraints({ advanced: [{ torch: !torchOn }] });
        setTorchOn(!torchOn);
      } catch (e) { console.error(e); }
    }
  };

  const handleSimulatedScan = (mockCode: string) => {
    if (scanCooldownRef.current) return;
    scanCooldownRef.current = true;
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(100);
    onScanSuccess(mockCode);
    onClose();
    setTimeout(() => { scanCooldownRef.current = false; }, 1500);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-between p-4 md:hidden">
      <div className="w-full flex justify-between items-center z-10 pt-2 px-2">
        <h2 className="text-white font-bold text-sm flex items-center gap-2">
          <Camera className="w-4 h-4 text-blue-400" />
          {t('산업용 바코드/QR/DataMatrix 스캐너')}
        </h2>
        <div className="flex items-center gap-2">
          {torchAvailable && (
            <button onClick={toggleTorch} className={`p-2.5 rounded-full ${torchOn ? 'bg-amber-400 text-black' : 'bg-white/10 text-white'}`}>
              {torchOn ? <Zap className="w-5 h-5" /> : <ZapOff className="w-5 h-5" />}
            </button>
          )}
          <button onClick={onClose} className="p-2.5 bg-white/10 text-white rounded-full hover:bg-white/20"><X className="w-5 h-5" /></button>
        </div>
      </div>

      <div className="relative w-full max-w-sm aspect-square my-auto rounded-3xl overflow-hidden border-2 border-blue-500/50 shadow-2xl flex items-center justify-center bg-neutral-900">
        {errorMsg ? <div className="p-6 text-center text-red-400 text-xs">{errorMsg}</div> : (
          <>
            <video ref={videoRef} className="w-full h-full object-cover" playsInline muted />
            <div className="absolute inset-8 border-2 border-dashed border-blue-400/80 rounded-2xl pointer-events-none flex items-center justify-center">
              <div className="w-full h-0.5 bg-red-500/80 shadow-[0_0_8px_rgba(239,68,68,0.8)] animate-pulse" />
            </div>
          </>
        )}
      </div>

      <div className="w-full max-w-sm bg-neutral-900/80 border border-white/10 p-3 rounded-2xl flex flex-col items-center gap-2 text-center text-xs text-neutral-300">
        <span className="text-[10px] text-blue-400 font-bold">지원 포맷: QR, EAN-13, DataMatrix, PDF417, Code128</span>
        <div className="flex gap-2">
          <button onClick={() => handleSimulatedScan('DM-PART-9901')} className="px-2.5 py-1.5 bg-blue-600/80 text-white text-[11px] font-bold rounded-lg hover:bg-blue-500">
            [DataMatrix 테스트]
          </button>
          <button onClick={() => handleSimulatedScan('PDF417-RAW-402')} className="px-2.5 py-1.5 bg-emerald-600/80 text-white text-[11px] font-bold rounded-lg hover:bg-emerald-500">
            [PDF417 테스트]
          </button>
        </div>
      </div>
    </div>
  );
}
