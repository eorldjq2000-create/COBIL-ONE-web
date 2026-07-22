'use client';

import React, { useState, useRef, useEffect } from 'react';
import { AlertTriangle, Lock, Unlock, ShieldAlert } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";

interface SliderLockProps {
  onUnlock: () => void;
  actionText?: string;
  dangerText?: string;
}

export default function SliderLock({
  onUnlock,
  actionText = '밀어서 승인 해제',
  dangerText = '이 작업은 영구적으로 원장을 수정/삭제합니다.',
}: SliderLockProps) {
    const { t } = useLanguage();
  const [sliderValue, setSliderValue] = useState(0);
  const [isUnlocked, setIsUnlocked] = useState(false);
  const sliderRef = useRef<HTMLInputElement>(null);

  const handleSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isUnlocked) return;
    const value = parseInt(e.target.value, 10);
    setSliderValue(value);

    if (value === 100) {
      setIsUnlocked(true);
      onUnlock();
    }
  };

  const handleSliderRelease = () => {
    if (!isUnlocked && sliderValue < 100) {
      setSliderValue(0);
    }
  };

  return (
    <div className="w-full p-4 border border-red-200 bg-red-50 dark:bg-red-900/10 dark:border-red-900/50 rounded-xl shadow-sm">
      <div className="flex items-start gap-3 mb-4">
        <ShieldAlert className="w-5 h-5 text-red-600 dark:text-red-400 mt-0.5 flex-shrink-0" />
        <div>
          <h4 className="text-sm font-bold text-red-800 dark:text-red-300">{t('파괴적 액션 록 (Slider Lock) 가동')}</h4>
          <p className="text-xs text-red-600 dark:text-red-400 mt-1">{dangerText}</p>
        </div>
      </div>

      <div className="relative h-12 bg-neutral-200 dark:bg-neutral-800 rounded-lg overflow-hidden flex items-center shadow-inner">
        {/* Background text */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none text-sm font-semibold text-neutral-400 dark:text-neutral-500">
          {isUnlocked ? '승인 완료' : actionText}
        </div>
        
        {/* Fill track */}
        <div 
          className="absolute left-0 top-0 bottom-0 bg-red-500/20 dark:bg-red-500/30 transition-all duration-75"
          style={{ width: `${sliderValue}%` }}
        />

        {/* Input Range */}
        <input
          type="range"
          ref={sliderRef}
          min="0"
          max="100"
          value={sliderValue}
          onChange={handleSliderChange}
          onMouseUp={handleSliderRelease}
          onTouchEnd={handleSliderRelease}
          disabled={isUnlocked}
          className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize z-10 disabled:cursor-not-allowed"
        />

        {/* Thumb Visualizer */}
        <div 
          className={`absolute top-1 bottom-1 w-10 rounded shadow-md flex items-center justify-center transition-all duration-75 pointer-events-none ${
            isUnlocked ? 'bg-red-600' : 'bg-white dark:bg-neutral-700'
          }`}
          style={{ left: `calc(${sliderValue}% - ${sliderValue * 0.4}px)`, marginLeft: '4px' }}
        >
          {isUnlocked ? (
            <Unlock className="w-4 h-4 text-white" />
          ) : (
            <Lock className="w-4 h-4 text-neutral-500 dark:text-neutral-400" />
          )}
        </div>
      </div>
    </div>
  );
}
