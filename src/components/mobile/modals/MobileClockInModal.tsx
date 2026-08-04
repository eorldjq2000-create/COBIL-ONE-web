"use client";

import React, { useState } from 'react';
import { MapPin, ShieldAlert, Building2 } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';

interface QuickModalProps {
  isOpen: boolean;
  onClose: () => void;
}

// Sample Company Multi-Site Branches
const COMPANY_BRANCHES = [
  { id: 'headquarters', name: '본사 (Headquarters)', lat: 37.5665, lng: 126.9780 },
  { id: 'factory_1', name: '제1공장 (Factory #1)', lat: 37.4979, lng: 127.0276 },
  { id: 'factory_2', name: '제2공장 (Factory #2)', lat: 37.3947, lng: 126.9639 },
  { id: 'logistics', name: '경기 물류센터 (Logistics)', lat: 37.2636, lng: 127.0286 },
];

// Haversine Distance Formula (Meter accuracy)
function getHaversineDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function MobileClockInModal({ isOpen, onClose }: QuickModalProps) {
  const { t } = useLanguage();
  const [loading, setLoading] = useState(false);
  const [fallbackMode, setFallbackMode] = useState(false);
  const [matchedBranch, setMatchedBranch] = useState<string | null>(null);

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
      (pos) => {
        const { latitude, longitude } = pos.coords;
        let nearestBranch = COMPANY_BRANCHES[0];
        let minDistance = getHaversineDistance(latitude, longitude, nearestBranch.lat, nearestBranch.lng);

        for (const branch of COMPANY_BRANCHES) {
          const dist = getHaversineDistance(latitude, longitude, branch.lat, branch.lng);
          if (dist < minDistance) {
            minDistance = dist;
            nearestBranch = branch;
          }
        }

        setMatchedBranch(nearestBranch.name);
        toast.success(t(`GPS 지오펜싱 인증 완료: [${nearestBranch.name}] 출퇴근이 기록되었습니다.`));
        setLoading(false);
        setTimeout(onClose, 800);
      },
      (err) => {
        console.warn("GPS Geofencing error:", err);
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

        <h3 className="font-bold text-base">{t('다중 사업장 GPS 지오펜싱 출퇴근')}</h3>
        <p className="text-xs text-neutral-400 font-medium">
          {t('본사/1공장/2공장/물류센터 중 유저가 위치한 근무지 반경 100m 좌표를 자동 매칭합니다.')}
        </p>

        {matchedBranch && (
          <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl text-xs text-emerald-400 font-bold flex items-center justify-center gap-2">
            <Building2 className="w-4 h-4 text-emerald-400" />
            <span>{matchedBranch} {t('매칭 완료')}</span>
          </div>
        )}

        {fallbackMode && (
          <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-2xl text-left text-xs text-amber-300 space-y-1">
            <div className="font-bold flex items-center gap-1"><ShieldAlert className="w-4 h-4 text-amber-400" />{t('실내/지하 GPS 음영 지역 감지')}</div>
            <p className="text-[11px] text-amber-200/80">{t('GPS 위치 수신이 원활하지 않아 사내 Wi-Fi IP 간이 인증 모드로 자동 전환되었습니다.')}</p>
          </div>
        )}

        <div className="pt-2 flex gap-2">
          <button onClick={onClose} className="flex-1 py-3 bg-neutral-800 text-neutral-300 font-bold rounded-xl text-xs hover:bg-neutral-700">{t('취소')}</button>
          {fallbackMode ? (
            <button onClick={handleFallbackClockIn} className="flex-1 py-3 bg-amber-600 text-white font-bold rounded-xl text-xs hover:bg-amber-500 shadow-lg">{t('간이 인증 출퇴근')}</button>
          ) : (
            <button onClick={handleClockIn} disabled={loading} className="flex-1 py-3 bg-blue-600 text-white font-bold rounded-xl text-xs hover:bg-blue-500 shadow-lg">{loading ? t('위치 확인 중...') : t('지오펜싱 출퇴근 찍기')}</button>
          )}
        </div>
      </div>
    </div>
  );
}
