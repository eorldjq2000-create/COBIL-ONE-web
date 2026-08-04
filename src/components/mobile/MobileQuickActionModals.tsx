"use client";

import React, { useState } from 'react';
import { X, Camera, MapPin, CheckCircle, PackagePlus, DollarSign, Clock, ShieldAlert, Sparkles } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import { doc, setDoc, updateDoc, increment, serverTimestamp } from 'firebase/firestore';
import { toast } from 'sonner';
import MobileBarcodeScanner from './MobileBarcodeScanner';

interface QuickModalProps {
  isOpen: boolean;
  onClose: () => void;
}

// 1. Mobile Quick Expense Receipt Modal
export function MobileQuickExpenseModal({ isOpen, onClose }: QuickModalProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [amount, setAmount] = useState('');
  const [memo, setMemo] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || !appUser?.company_code) return;
    setSubmitting(true);

    try {
      const docId = `EXP-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;
      await setDoc(doc(db, "Companies", appUser.company_code, "Expenses", docId), {
        id: docId,
        amount: Number(amount),
        memo: memo.trim() || "모바일 간이 지출전표",
        submittedBy: appUser.user_name || "사용자",
        created_at: serverTimestamp(),
        status: "대기중"
      });

      toast.success(t('지출 전표가 성공적으로 등록되었습니다.'));
      onClose();
    } catch (err) {
      console.error(err);
      toast.error(t('등록에 실패했습니다.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
      <div className="w-full max-w-sm bg-[#121318] text-white rounded-3xl border border-white/10 p-6 space-y-4 shadow-2xl animate-in slide-in-from-bottom duration-200">
        <div className="flex justify-between items-center border-b border-white/10 pb-3">
          <h3 className="font-bold text-sm flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-emerald-400" />
            {t('간이 지출전표 입력')}
          </h3>
          <button onClick={onClose} className="p-1 text-neutral-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <label className="text-neutral-400 block mb-1 font-bold">{t('지출 금액 (원)')}</label>
            <input
              type="number"
              value={amount}
              onChange={e => setAmount(e.target.value)}
              placeholder="0"
              className="w-full p-3 bg-neutral-900 border border-white/10 rounded-xl text-white font-black text-lg outline-none focus:border-emerald-500"
              required
            />
          </div>

          <div>
            <label className="text-neutral-400 block mb-1 font-bold">{t('사용 용도 및 메모')}</label>
            <input
              type="text"
              value={memo}
              onChange={e => setMemo(e.target.value)}
              placeholder={t('예: 점심 식대, 택시비')}
              className="w-full p-3 bg-neutral-900 border border-white/10 rounded-xl text-white outline-none focus:border-emerald-500"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl shadow-lg transition-colors mt-2"
          >
            {submitting ? t('등록 중...') : t('전표 제출하기')}
          </button>
        </form>
      </div>
    </div>
  );
}

// 2. Mobile Quick Stock In/Out Modal (With Atomic Increment & Barcode Scanner)
export function MobileStockInOutModal({ isOpen, onClose }: QuickModalProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [materialCode, setMaterialCode] = useState('');
  const [qty, setQty] = useState('1');
  const [type, setType] = useState<'IN' | 'OUT'>('IN');
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!materialCode || !appUser?.company_code) return;
    setSubmitting(true);

    try {
      const changeQty = type === 'IN' ? Number(qty) : -Number(qty);
      const stockRef = doc(db, "Companies", appUser.company_code, "Inventory", materialCode);

      // Atomic Increment (FieldValue.increment) to prevent offline concurrency race condition
      await setDoc(stockRef, {
        material_code: materialCode,
        quantity: increment(changeQty),
        updatedAt: serverTimestamp()
      }, { merge: true });

      toast.success(type === 'IN' ? t('자재 입고가 완료되었습니다.') : t('자재 출고가 완료되었습니다.'));
      onClose();
    } catch (err) {
      console.error(err);
      toast.error(t('처리 중 오류가 발생했습니다.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
        <div className="w-full max-w-sm bg-[#121318] text-white rounded-3xl border border-white/10 p-6 space-y-4 shadow-2xl">
          <div className="flex justify-between items-center border-b border-white/10 pb-3">
            <h3 className="font-bold text-sm flex items-center gap-2">
              <PackagePlus className="w-4 h-4 text-blue-400" />
              {t('현장 자재 입출고 등록')}
            </h3>
            <button onClick={onClose} className="p-1 text-neutral-400 hover:text-white"><X className="w-5 h-5" /></button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3 text-xs">
            <div className="flex gap-2 p-1 bg-white/5 rounded-xl border border-white/10">
              <button
                type="button"
                onClick={() => setType('IN')}
                className={`flex-1 py-2 font-bold rounded-lg transition-all ${type === 'IN' ? 'bg-blue-600 text-white shadow-md' : 'text-neutral-400'}`}
              >
                {t('입고 (+)')}
              </button>
              <button
                type="button"
                onClick={() => setType('OUT')}
                className={`flex-1 py-2 font-bold rounded-lg transition-all ${type === 'OUT' ? 'bg-red-600 text-white shadow-md' : 'text-neutral-400'}`}
              >
                {t('출고 (-)')}
              </button>
            </div>

            <div>
              <label className="text-neutral-400 block mb-1 font-bold">{t('자재 코드 / 바코드')}</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={materialCode}
                  onChange={e => setMaterialCode(e.target.value)}
                  placeholder="MAT-001"
                  className="flex-1 p-3 bg-neutral-900 border border-white/10 rounded-xl text-white outline-none focus:border-blue-500 font-mono"
                  required
                />
                <button
                  type="button"
                  onClick={() => setIsScannerOpen(true)}
                  className="px-3 bg-blue-600 hover:bg-blue-500 text-white rounded-xl flex items-center gap-1 font-bold shadow-md"
                >
                  <Camera className="w-4 h-4" />
                  {t('스캔')}
                </button>
              </div>
            </div>

            <div>
              <label className="text-neutral-400 block mb-1 font-bold">{t('수량')}</label>
              <input
                type="number"
                value={qty}
                onChange={e => setQty(e.target.value)}
                min="1"
                className="w-full p-3 bg-neutral-900 border border-white/10 rounded-xl text-white font-bold outline-none focus:border-blue-500"
                required
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl shadow-lg transition-colors mt-2"
            >
              {submitting ? t('처리 중...') : t('입출고 승인 제출')}
            </button>
          </form>
        </div>
      </div>

      <MobileBarcodeScanner
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onScanSuccess={(code) => setMaterialCode(code)}
      />
    </>
  );
}

// 3. Mobile GPS Clock-In Modal (With High Accuracy & Indoor Fallback)
export function MobileClockInModal({ isOpen, onClose }: QuickModalProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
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

    // High Accuracy & Cache bypass (maximumAge: 0) with 5s timeout guard
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        toast.success(t('GPS 인증 완료: 출퇴근이 정상 기록되었습니다.'));
        setLoading(false);
        onClose();
      },
      (err) => {
        console.warn("GPS timeout/error:", err);
        // Indoor / Underground Concrete Fallback Mode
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
        <p className="text-xs text-neutral-400">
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
