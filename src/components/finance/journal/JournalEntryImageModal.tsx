import React, { useState } from 'react';
import { RotateCw, ZoomIn, Download, XCircle } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';

interface JournalEntryImageModalProps {
  viewImage: string;
  onClose: () => void;
}

export default function JournalEntryImageModal({ viewImage, onClose }: JournalEntryImageModalProps) {
  const { t } = useLanguage();
  const [rotation, setRotation] = useState(0);
  const [scale, setScale] = useState(1);

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4">
      <div className="absolute top-4 right-4 flex items-center gap-4">
        <button onClick={() => setRotation(r => r - 90)} className="text-white hover:text-indigo-400 p-2 bg-white dark:bg-neutral-950/10 rounded-full backdrop-blur-sm">
          <RotateCw className="w-6 h-6 -scale-x-100" />
        </button>
        <button onClick={() => setRotation(r => r + 90)} className="text-white hover:text-indigo-400 p-2 bg-white dark:bg-neutral-950/10 rounded-full backdrop-blur-sm">
          <RotateCw className="w-6 h-6" />
        </button>
        <button onClick={() => setScale(s => Math.min(s + 0.5, 3))} className="text-white hover:text-indigo-400 p-2 bg-white dark:bg-neutral-950/10 rounded-full backdrop-blur-sm">
          <ZoomIn className="w-6 h-6" />
        </button>
        <a href={viewImage} download="receipt.jpg" className="text-white hover:text-emerald-400 p-2 bg-white dark:bg-neutral-950/10 rounded-full backdrop-blur-sm">
          <Download className="w-6 h-6" />
        </a>
        <button onClick={onClose} className="text-white hover:text-red-400 p-2 bg-white dark:bg-neutral-950/10 rounded-full backdrop-blur-sm ml-4">
          <XCircle className="w-8 h-8" />
        </button>
      </div>
      <div className="overflow-auto max-w-full max-h-full custom-scrollbar flex items-center justify-center p-8">
        <img 
          src={viewImage} 
          alt={t('영수증 원본')} 
          style={{ transform: `rotate(${rotation}deg) scale(${scale})`, transition: 'transform 0.2s ease-in-out' }}
          className="max-w-none shadow-2xl origin-center"
        />
      </div>
    </div>
    </ModalPortal>
  );
}
