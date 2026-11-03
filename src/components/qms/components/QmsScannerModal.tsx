"use client";

import dynamic from "next/dynamic";
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from "@/components/common/ModalPortal";

const MobileBarcodeScanner = dynamic(() => import("@/components/mobile/MobileBarcodeScanner"), { ssr: false });

interface Props {
  isOpen: boolean;
  onScan: (decodedText: string) => void;
  onClose: () => void;
}

export function QmsScannerModal({ isOpen, onScan, onClose }: Props) {
  const { t } = useLanguage();
  if (!isOpen) return null;
  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/80 flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-sm bg-white dark:bg-neutral-800 rounded-2xl p-4 space-y-4">
          <h3 className="font-bold text-center text-sm">{t("카메라로 LOT 바코드를 스캔하세요")}</h3>
          <MobileBarcodeScanner isOpen={isOpen} onScanSuccess={onScan} onClose={onClose} />
        </div>
      </div>
    </ModalPortal>
  );
}
