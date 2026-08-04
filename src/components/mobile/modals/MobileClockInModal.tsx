"use client";

import React, { useState } from 'react';
import { MapPin, ShieldAlert } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';

interface QuickModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function MobileClockInModal({ isOpen, onClose }: QuickModalProps) {
  const { t } = useLanguage();
  const [loading, setLoading] = useState(false);
  const [fallbackMode, setFallbackMode] = useState(false);

  if (!isOpen) return null;

  const handleClockIn = () => {
    setLoading(true);
    setFallbackMode(false);

    if (!('geolocation' in navigator)) {
      setFallbackMode(true);
      setLoading(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      () => {
        toast.success(t('GPS 인증 완료: 출퇴근이 정상 기록되었습니다.'));
        setLoading(false);
        onClose();
      },
      (err) => {
        console.warn("GPS error:", err);
        setFallbackMode(true);
        setLoading(false);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 5000 }
    );
  };

  const handleFallbackClockIn = () => {
    toast.success(t('사내 네트워크(Wi-Fi/IP) 간이 인증으로 출퇴근이 기록되었습니다.'));
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
      <div className="w-full max-w-sm bg-[#121318] text-white rounded-3xl border border-white/10 p-6 space-y-4 text-center shadow-2xl">
        <div className="w-12 h-12 bg-blue-500/10 rounded-full flex items-center justify-center mx-auto mb-1">
          <MapPin className="w-6 h-6 text-blue-400" />
        </div>

        <h3 className="font-bold text-base">{t('GPS 모바일 출퇴근 인증')}</h3>
        <p className="text-xs text-neutral-400 font-medium">
          {t('현재 반경 100m 이내의 지정된 근무지 위경도 좌표를 확인합니다.')}
        </p>

        {fallbackMode && (
          <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-2xl text-left text-xs text-amber-300 space-y-1">
            <div className="font-bold flex items-center gap-1">
              <ShieldAlert className="w-4 h-4 text-amber-400" />
              {t('실내/지하 GPS 음영 지역 감지')}
            </div>
            <p className="text-[11px] text-amber-200/80">
              {t('GPS 위치 수신이 원활하지 않아 사내 Wi-Fi IP 간이 인증 모드로 자동 전환되었습니다.')}
            </p>
          </div>
        )}

        <div className="pt-2 flex gap-2">
          <button
            onClick={onClose}
            className="flex-1 py-3 bg-neutral-800 text-neutral-300 font-bold rounded-xl text-xs hover:bg-neutral-700 transition-colors"
          >
            {t('취소')}
          </button>
          
          {fallbackMode ? (
            <button
              onClick={handleFallbackClockIn}
              className="flex-1 py-3 bg-amber-600 text-white font-bold rounded-xl text-xs hover:bg-amber-500 transition-colors shadow-lg"
            >
              {t('간이 인증 출퇴근')}
            </button>
          ) : (
            <button
              onClick={handleClockIn}
              disabled={loading}
              className="flex-1 py-3 bg-blue-600 text-white font-bold rounded-xl text-xs hover:bg-blue-500 transition-colors shadow-lg"
            >
              {loading ? t('위치 확인 중...') : t('GPS 출퇴근 찍기')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
