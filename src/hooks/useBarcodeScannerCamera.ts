"use client"

import { useEffect, useRef, useState } from "react"
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode"
import { pickCamera } from "./useBarcodeScannerCamera.logic"

export function useBarcodeScannerCamera(
  isManualMode: boolean,
  scannerKey: number,
  onScanSuccess: (text: string) => void
) {
  const [scanResult, setScanResult] = useState<string | null>(null)
  const html5QrCodeRef = useRef<Html5Qrcode | null>(null)

  useEffect(() => {
    if (isManualMode) return;
    let isMounted = true;

    const timer = setTimeout(async () => {
      try {
        if (!isMounted) return;
        const cameras = await Html5Qrcode.getCameras().catch(() => []);
        const backCamera = pickCamera(cameras);

        const html5QrCode = new Html5Qrcode("reader");
        html5QrCodeRef.current = html5QrCode;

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
          if (!isMounted) return;
          setScanResult(decodedText);
          onScanSuccess(decodedText);
        };

        if (backCamera) {
          await html5QrCode.start({ deviceId: backCamera.id }, config, handleSuccess, () => {});
        } else {
          await html5QrCode.start({ facingMode: "environment" }, config, handleSuccess, () => {});
        }

        if (!isMounted) {
          html5QrCode.stop().catch(() => {});
          html5QrCodeRef.current = null;
        }
      } catch (err) {
        console.warn("Camera init retry or fallback:", err);
        try {
          if (!isMounted) return;
          const html5QrCode = new Html5Qrcode("reader");
          html5QrCodeRef.current = html5QrCode;
          await html5QrCode.start(
            { facingMode: "environment" },
            { fps: 10, qrbox: { width: 250, height: 250 } },
            (decodedText: string) => {
              if (!isMounted) return;
              setScanResult(decodedText);
              onScanSuccess(decodedText);
            },
            () => {}
          );
          if (!isMounted) {
            html5QrCode.stop().catch(() => {});
            html5QrCodeRef.current = null;
          }
        } catch (e) {
          console.error("Camera init failed completely:", e);
        }
      }
    }, 300);

    return () => {
      isMounted = false;
      clearTimeout(timer);
      if (html5QrCodeRef.current) {
        const scanner = html5QrCodeRef.current;
        html5QrCodeRef.current = null;
        scanner.stop().catch(() => {});
      }
    };
  }, [isManualMode, scannerKey, onScanSuccess]);

  return {
    scanResult,
    setScanResult
  };
}
