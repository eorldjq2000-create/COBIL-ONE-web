"use client";

import React from "react";
import { ZoomIn, ZoomOut, RotateCw } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface TaxOcrPreviewPaneProps {
  previewUrl: string;
  fileType: string | null;
  zoomLevel: number;
  rotation: number;
  handleZoomIn: () => void;
  handleZoomOut: () => void;
  handleRotate: () => void;
}

export default function TaxOcrPreviewPane({
  previewUrl,
  fileType,
  zoomLevel,
  rotation,
  handleZoomIn,
  handleZoomOut,
  handleRotate,
}: TaxOcrPreviewPaneProps) {
  const { t } = useLanguage();
  return (
    <div className="w-full md:w-1/2 flex flex-col gap-2 max-h-[250px] md:max-h-[600px] rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-950 relative overflow-hidden group md:sticky md:top-0">
      <div className="absolute top-2 right-2 z-10 flex items-center gap-1 bg-white/90 dark:bg-neutral-900/90 backdrop-blur-sm p-1 rounded-lg shadow-sm opacity-0 group-hover:opacity-100 transition-opacity">
        <button type="button" onClick={handleZoomIn} className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-md text-neutral-600 dark:text-neutral-300">
          <ZoomIn className="w-4 h-4" />
        </button>
        <button type="button" onClick={handleZoomOut} className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-md text-neutral-600 dark:text-neutral-300">
          <ZoomOut className="w-4 h-4" />
        </button>
        <button type="button" onClick={handleRotate} className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-md text-neutral-600 dark:text-neutral-300">
          <RotateCw className="w-4 h-4" />
        </button>
      </div>
      <div className="w-full h-full overflow-auto flex items-center justify-center custom-scrollbar">
        {fileType === 'pdf' ? (
          <iframe src={previewUrl} className="w-full h-[600px] border-0" />
        ) : (
          <img 
            src={previewUrl} 
            alt={t('미리보기')} 
            style={{ transform: `scale(${zoomLevel}) rotate(${rotation}deg)`, transformOrigin: 'center' }} 
            className="max-w-none transition-transform duration-200"
          />
        )}
      </div>
    </div>
  );
}
