"use client";

import React, { useRef, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useLanguage } from '@/contexts/LanguageContext';
import { PenTool, RotateCcw, CheckCircle2, X } from 'lucide-react';

interface FullScreenSignatureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApply: (dataUrl: string) => void;
  getOptimizedDataUrl: (canvas: HTMLCanvasElement | null) => string;
}

export default function FullScreenSignatureModal({
  isOpen,
  onClose,
  onApply,
  getOptimizedDataUrl,
}: FullScreenSignatureModalProps) {
  const { t } = useLanguage();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasDrawn, setHasDrawn] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
      const rect = canvas.getBoundingClientRect();
      const cssWidth = rect.width || 380;
      const cssHeight = rect.height || 320;

      canvas.width = cssWidth * dpr;
      canvas.height = cssHeight * dpr;
      ctx.scale(dpr, dpr);

      ctx.lineWidth = 3.0;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#0f172a';
    }, 50);

    return () => clearTimeout(timer);
  }, [isOpen]);

  if (!isOpen || typeof document === 'undefined') return null;

  const getCoordinates = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    if ('touches' in e) {
      const touch = e.touches[0];
      return { x: touch.clientX - rect.left, y: touch.clientY - rect.top };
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
  };

  const handleApplyClick = () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasDrawn) return;
    const dataUrl = getOptimizedDataUrl(canvas);
    onApply(dataUrl);
    onClose();
  };

  return createPortal(
    <div className="fixed inset-0 z-[10000] bg-black/80 backdrop-blur-md flex flex-col p-4 sm:p-6 animate-in fade-in">
      <div className="flex items-center justify-between pb-3 text-white">
        <div className="flex items-center gap-2">
          <PenTool className="w-5 h-5 text-indigo-400" />
          <h3 className="font-extrabold text-sm sm:text-base">{t('전체화면 전자서명')}</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-xl transition"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 relative border-2 border-dashed border-indigo-400/50 rounded-2xl overflow-hidden bg-white dark:bg-neutral-900 shadow-2xl">
        <canvas
          ref={canvasRef}
          onMouseDown={startDrawing}
          onMouseMove={draw}
          onMouseUp={stopDrawing}
          onMouseLeave={stopDrawing}
          onTouchStart={startDrawing}
          onTouchMove={draw}
          onTouchEnd={stopDrawing}
          className="w-full h-full cursor-crosshair touch-none"
        />
        {!hasDrawn && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none text-neutral-400 text-sm font-bold">
            {t('손가락 또는 펜으로 넓게 서명해 주세요')}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 pt-4">
        <button
          type="button"
          onClick={handleClear}
          className="flex items-center gap-1.5 px-4 py-3 text-sm font-bold text-neutral-300 bg-neutral-800 hover:bg-neutral-700 rounded-xl transition"
        >
          <RotateCcw className="w-4 h-4" />
          {t('다시 쓰기')}
        </button>

        <button
          type="button"
          disabled={!hasDrawn}
          onClick={handleApplyClick}
          className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-sm font-extrabold rounded-xl transition shadow-lg flex items-center justify-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4" />
          {t('서명 완료 및 적용')}
        </button>
      </div>
    </div>,
    document.body
  );
}
