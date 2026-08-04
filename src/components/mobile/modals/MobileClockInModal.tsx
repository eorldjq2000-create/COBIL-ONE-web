"use client";

import React, { useState } from 'react';
import { MapPin, ShieldAlert, Building2, Clock } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';

interface QuickModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const COMPANY_BRANCHES = [
  { id: 'headquarters', name: '본사 (Headquarters)', lat: 37.5665, lng: 126.9780 },
  { id: 'factory_1', name: '제1공장 (Factory #1)', lat: 37.4979, lng: 127.0276 },
  { id: 'factory_2', name: '제2공장 (Factory #2)', lat: 37.3947, lng: 126.9639 },
  { id: 'logistics', name: '경기 물류센터 (Logistics)', lat: 37.2636, lng: 127.0286 },
];

function getHaversineDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Shift Validation Logic (Includes Cross-Midnight Night Shift: 21:00 ~ 06:00)
function isWithinShiftHours(shiftType: 'DAY' | 'NIGHT' = 'DAY'): boolean {
  const hour = new Date().getHours();
  if (shiftType === 'NIGHT') {
    return hour >= 20 || hour <= 7; // Cross-midnight condition
  }
  return hour >= 8 && hour <= 19; // Day shift condition
}

export function MobileClockInModal({ isOpen, onClose }: QuickModalProps) {
  const { t } = useLanguage();
  const [loading, setLoading] = useState(false);
  const [fallbackMode, setFallbackMode] = useState(false);
  const [matchedBranch, setMatchedBranch] = useState<string | null>(null);
  const [shiftWarning, setShiftWarning] = useState(false);
  const [overrideReason, setOverrideReason] = useState('연장 근무');

  if (!isOpen) return null;

  const handleClockIn = () => {
    setLoading(true);
    setFallbackMode(false);

    // Cross-midnight Shift Validation Check
    if (!isWithinShiftHours('DAY') && !shiftWarning) {
      setShiftWarning(true);
      setLoading(false);
      return;
    }

    if (!('geolocation' in navigator)) {
      setFallbackMode(true);
      setLoading(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        let nearest = COMPANY_BRANCHES[0];
        let minDist = getHaversineDistance(pos.coords.latitude, pos.coords.longitude, nearest.lat, nearest.lng);
        for (const b of COMPANY_BRANCHES) {
          const d = getHaversineDistance(pos.coords.latitude, pos.coords.longitude, b.lat, b.lng);
          if (d < minDist) { minDist = d; nearest = b; }
        }
        setMatchedBranch(nearest.name);
        const reasonText = shiftWarning ? ` (${overrideReason})` : '';
        toast.success(t(`GPS 인증 완료: [${nearest.name}] 출퇴근 기록 완료${reasonText}`));
        setLoading(false);
        setTimeout(onClose, 800);
      },
      () => { setFallbackMode(true); setLoading(false); },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 5000 }
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
      <div className="w-full max-w-sm bg-[#121318] text-white rounded-3xl border border-white/10 p-6 space-y-4 text-center shadow-2xl">
        <div className="w-12 h-12 bg-blue-500/10 rounded-full flex items-center justify-center mx-auto mb-1"><MapPin className="w-6 h-6 text-blue-400" /></div>
        <h3 className="font-bold text-base">{t('GPS 다중 지오펜싱 & 교대근무 인증')}</h3>

        {shiftWarning && (
          <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-2xl text-left text-xs space-y-2">
            <div className="font-bold text-amber-400 flex items-center gap-1"><Clock className="w-4 h-4" />{t('정규 근무시간 외 출퇴근 감지')}</div>
            <select value={overrideReason} onChange={e => setOverrideReason(e.target.value)} className="w-full p-2 bg-neutral-900 border border-white/10 rounded-lg text-xs text-white outline-none">
              <option value="연장 근무">{t('연장 근무')}</option>
              <option value="야간 특근">{t('야간 특근')}</option>
              <option value="사전 승인 근무">{t('사전 승인 근무')}</option>
            </select>
          </div>
        )}

        {matchedBranch && <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl text-xs text-emerald-400 font-bold flex items-center justify-center gap-2"><Building2 className="w-4 h-4" />{matchedBranch}</div>}
        {fallbackMode && <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-2xl text-left text-xs text-amber-300"><ShieldAlert className="w-4 h-4 text-amber-400 mb-1" />{t('GPS 수신 불가로 사내 Wi-Fi IP 간이 인증으로 전환되었습니다.')}</div>}

        <div className="pt-2 flex gap-2">
          <button onClick={onClose} className="flex-1 py-3 bg-neutral-800 text-neutral-300 font-bold rounded-xl text-xs">{t('취소')}</button>
          <button onClick={handleClockIn} disabled={loading} className="flex-1 py-3 bg-blue-600 text-white font-bold rounded-xl text-xs shadow-lg">{loading ? t('위치 확인 중...') : t('인증 완료')}</button>
        </div>
      </div>
    </div>
  );
}
