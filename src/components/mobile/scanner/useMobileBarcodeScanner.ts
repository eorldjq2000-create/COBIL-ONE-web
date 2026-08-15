"use client";

import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { useLanguage } from '@/contexts/LanguageContext';

interface UseMobileBarcodeScannerProps {
  isOpen: boolean;
  onClose: () => void;
  onScanSuccess: (code: string) => void;
}

export function useMobileBarcodeScanner({ isOpen, onClose, onScanSuccess }: UseMobileBarcodeScannerProps) {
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

  return {
    torchAvailable,
    torchOn,
    errorMsg,
    stopScanner,
    toggleTorch
  };
}
