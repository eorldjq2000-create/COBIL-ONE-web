"use client"

import { useEffect, useRef, useState } from "react"
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode"

export function useBarcodeScannerCamera(isManualMode: boolean, scannerKey: number, onScanSuccess: (text: string) => void) {
  const [scanResult, setScanResult] = useState<string | null>(null)

  useEffect(() => {
    if (!isManualMode) {
      const timer = setTimeout(async () => {
        try {
          const cameras = await Html5Qrcode.getCameras();
          const backCamera = cameras.find(c => c.label.toLowerCase().includes('back') || c.label.toLowerCase().includes('rear'));
          
          const html5QrCode = new Html5Qrcode("reader");
          const config = { 
            fps: 10, 
            qrbox: { width: 250, height: 250 },
            formatsToSupport: [
              Html5QrcodeSupportedFormats.QR_CODE,
              Html5QrcodeSupportedFormats.EAN_13,
              Html5QrcodeSupportedFormats.CODE_128
            ]
          };

          const handleSuccess = (decodedText: string) => {
            onScanSuccess(decodedText);
          };

          if (backCamera) {
            await html5QrCode.start({ deviceId: backCamera.id }, config, handleSuccess, () => {});
          } else {
            await html5QrCode.start({ facingMode: "environment" }, config, handleSuccess, () => {});
          }

          return () => {
            html5QrCode.stop().catch(console.error);
          };
        } catch (err) {
          console.warn("Camera init retry or fallback:", err);
          try {
            const html5QrCode = new Html5Qrcode("reader");
            await html5QrCode.start(
              { facingMode: "environment" },
              { fps: 10, qrbox: { width: 250, height: 250 } },
              (decodedText: string) => onScanSuccess(decodedText),
              () => {}
            );
          } catch (e) {
            console.error("Camera init failed completely:", e);
          }
        }
      }, 300);

      return () => clearTimeout(timer);
    }
  }, [isManualMode, scannerKey]);

  return {
    scanResult,
    setScanResult
  };
}
