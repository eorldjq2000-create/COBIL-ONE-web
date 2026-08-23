"use client";

import React, { useRef, useState, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { PenTool, RotateCcw, CheckCircle2, Maximize2 } from 'lucide-react';
import FullScreenSignatureModal from './components/FullScreenSignatureModal';

interface DigitalSignaturePadProps {
  onSaveSignature: (dataUrl: string) => void;
  onChangeSignature?: (dataUrl: string | null) => void;
  onClear?: () => void;
}

export default function DigitalSignaturePad({ onSaveSignature, onChangeSignature, onClear }: DigitalSignaturePadProps) {
  const { t } = useLanguage();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasDrawn, setHasDrawn] = useState(false);
  const [isApplied, setIsApplied] = useState(false);
  const [isFullScreen, setIsFullScreen] = useState(false);

  const getOptimizedSignatureDataUrl = (canvas: HTMLCanvasElement | null): string => {
    if (!canvas) return '';
    try {
      const webpUrl = canvas.toDataURL('image/webp', 0.85);
      if (webpUrl.startsWith('data:image/webp')) return webpUrl;
    } catch {}
    return canvas.toDataURL('image/png');
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = (rect.width || 380) * dpr;
    canvas.height = 140 * dpr;
    ctx.scale(dpr, dpr);
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0f172a';
  }, []);

  const getCoordinates = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    if ('touches' in e) {
      return { x: e.touches[0].clientX - rect.left, y: e.touches[0].clientY - rect.top };
    }
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if ('touches' in e && e.cancelable) e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { x, y } = getCoordinates(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    setIsDrawing(true);
    setHasDrawn(true);
    setIsApplied(false);
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    if ('touches' in e && e.cancelable) e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { x, y } = getCoordinates(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const stopDrawing = () => {
    if (!isDrawing) return;
    setIsDrawing(false);
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.closePath();
      const dataUrl = getOptimizedSignatureDataUrl(canvas);
      if (onChangeSignature) onChangeSignature(dataUrl);
    }
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();

    setHasDrawn(false);
    setIsApplied(false);
    if (onClear) onClear();
    if (onChangeSignature) onChangeSignature(null);
  };

  const handleApply = (dataUrl?: string) => {
    const finalUrl = dataUrl || (canvasRef.current ? getOptimizedSignatureDataUrl(canvasRef.current) : '');
    if (!finalUrl) return;
    setIsApplied(true);
    setHasDrawn(true);
    onSaveSignature(finalUrl);
  };

  return (
    <div className="w-full max-w-md bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 space-y-3 shadow-md">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-bold flex items-center gap-1.5 text-neutral-800 dark:text-neutral-200">
          <PenTool className="w-4 h-4 text-blue-600" />
          {t('전자결재 디지털 서명')}
        </h4>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsFullScreen(true)}
            className="flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 rounded-md transition"
          >
            <Maximize2 className="w-3 h-3" />
            <span>{t('전체화면')}</span>
          </button>
          <span className="text-[10px] text-neutral-400 font-medium hidden sm:inline">
            {t('마우스 또는 터치로 서명하세요')}
          </span>
        </div>
      </div>

      <div className="relative border-2 border-dashed border-neutral-300 dark:border-neutral-700 rounded-xl overflow-hidden bg-neutral-50 dark:bg-neutral-800/50">
        <canvas
          ref={canvasRef}
          width={380}
          height={140}
          onMouseDown={startDrawing}
          onMouseMove={draw}
          onMouseUp={stopDrawing}
          onMouseLeave={stopDrawing}
          onTouchStart={startDrawing}
          onTouchMove={draw}
          onTouchEnd={stopDrawing}
          className="w-full h-[140px] cursor-crosshair touch-none"
        />
        {!hasDrawn && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none text-neutral-400 text-xs font-medium">
            {t('이곳에 정자로 서명해 주세요')}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={handleClear}
          className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          {t('다시 쓰기')}
        </button>

        <button
          type="button"
          disabled={!hasDrawn}
          onClick={() => handleApply()}
          className={`flex items-center gap-1 px-4 py-1.5 text-xs font-bold rounded-lg disabled:opacity-40 transition shadow-sm ${
            isApplied ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : 'bg-blue-600 hover:bg-blue-700 text-white'
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          {isApplied ? t('서명 적용 완료') : t('서명 날인 적용')}
        </button>
      </div>

      <FullScreenSignatureModal
        isOpen={isFullScreen}
        onClose={() => setIsFullScreen(false)}
        onApply={(dataUrl) => handleApply(dataUrl)}
        getOptimizedDataUrl={getOptimizedSignatureDataUrl}
      />
    </div>
  );
}
