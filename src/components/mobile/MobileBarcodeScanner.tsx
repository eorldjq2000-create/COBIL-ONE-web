"use client";

import React, { useEffect, useRef, useState } from 'react';
import { X, Zap, ZapOff, Camera } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';

interface MobileBarcodeScannerProps {
  isOpen: boolean;
  onClose: () => void;
  onScanSuccess: (code: string) => void;
}

export default function MobileBarcodeScanner({ isOpen, onClose, onScanSuccess }: MobileBarcodeScannerProps) {
  const { t } = useLanguage();
  const html5QrCodeRef = useRef<Html5Qrcode | null>(null);
  const startPromiseRef = useRef<Promise<void> | null>(null);
  const isScanningRef = useRef(false);
  const isMountedRef = useRef(false);
  const scanCooldownRef = useRef(false);

  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const stopScanner = async () => {
    isMountedRef.current = false;
    setTorchOn(false);
    setTorchAvailable(false);

    // If start() is currently resolving, wait for it before calling stop()
    if (startPromiseRef.current) {
      try {
        await startPromiseRef.current;
      } catch (e) {
        // start promise failed or rejected
      }
    }

    if (html5QrCodeRef.current) {
      const instance = html5QrCodeRef.current;
      html5QrCodeRef.current = null;
      isScanningRef.current = false;
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
        await instance.clear();
      } catch (e) {
        console.error("MobileBarcodeScanner stop error:", e);
      }
    }
  };

  useEffect(() => {
    if (!isOpen) {
      stopScanner();
      return;
    }

    isMountedRef.current = true;
    const elementId = "mobile-reader";

    const startScanner = async () => {
      if (!isMountedRef.current) return;
      setErrorMsg(null);
      try {
        const cameras = await Html5Qrcode.getCameras().catch(() => []);
        if (!isMountedRef.current) return;

        const backCamera = cameras.find(c => 
          c.label.toLowerCase().includes('back') || 
          c.label.toLowerCase().includes('rear') || 
          c.label.toLowerCase().includes('environment')
        );

        const html5QrCode = new Html5Qrcode(elementId);
        html5QrCodeRef.current = html5QrCode;

        const config = {
          fps: 10,
          qrbox: { width: 250, height: 250 },
          formatsToSupport: [
            Html5QrcodeSupportedFormats.QR_CODE,
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.DATA_MATRIX,
            Html5QrcodeSupportedFormats.PDF_417
          ]
        };

        const handleSuccess = (decodedText: string) => {
          if (scanCooldownRef.current) return;
          scanCooldownRef.current = true;
          if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
            try { navigator.vibrate(100); } catch (e) {}
          }

          stopScanner();
          onScanSuccess(decodedText);
          onClose();

          setTimeout(() => {
            scanCooldownRef.current = false;
          }, 1500);
        };

        const cameraConfig = backCamera ? { deviceId: backCamera.id } : { facingMode: "environment" };

        const startPromise = html5QrCode.start(
          cameraConfig,
          config,
          handleSuccess,
          () => {}
        );
        startPromiseRef.current = startPromise;
        await startPromise;

        // If closed while startPromise was pending
        if (!isMountedRef.current) {
          await stopScanner();
          return;
        }

        isScanningRef.current = true;
        try {
          const videoElem = document.querySelector(`#${elementId} video`) as HTMLVideoElement;
          if (videoElem && videoElem.srcObject) {
            const stream = videoElem.srcObject as MediaStream;
            const track = stream.getVideoTracks()[0];
            if (track && track.getCapabilities && 'torch' in track.getCapabilities()) {
              setTorchAvailable(true);
            } else {
              setTorchAvailable(false);
            }
          }
        } catch (e) {
          setTorchAvailable(false);
        }
      } catch (err: any) {
        console.error("MobileBarcodeScanner start error:", err);
        if (isMountedRef.current) {
          setErrorMsg(t('카메라에 접근할 수 없습니다. 권한을 확인해주세요.'));
        }
      } finally {
        startPromiseRef.current = null;
      }
    };

    const timer = setTimeout(() => {
      startScanner();
    }, 300);

    return () => {
      isMountedRef.current = false;
      clearTimeout(timer);
      stopScanner();
    };
  }, [isOpen]);

  const toggleTorch = async () => {
    if (!html5QrCodeRef.current || !isScanningRef.current) return;
    try {
      const nextTorch = !torchOn;
      await html5QrCodeRef.current.applyVideoConstraints({
        advanced: [{ torch: nextTorch }]
      } as any);
      setTorchOn(nextTorch);
    } catch (e) {
      console.error("Torch toggle failed:", e);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-between p-4 md:hidden">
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
              className={`p-2.5 rounded-full transition-colors ${torchOn ? 'bg-amber-400 text-black' : 'bg-white/10 text-white'}`}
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
            className="p-2.5 bg-white/10 text-white rounded-full hover:bg-white/20 transition-colors"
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
        <span className="text-[10px] text-blue-400 font-bold">지원 포맷: QR, EAN-13, DataMatrix, PDF417, Code128</span>
      </div>
    </div>
  );
}
