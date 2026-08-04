"use client";

import React, { useState } from 'react';
import { X, Camera, PackagePlus } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import { doc, setDoc, increment, serverTimestamp } from 'firebase/firestore';
import { toast } from 'sonner';
import MobileBarcodeScanner from '../MobileBarcodeScanner';

interface QuickModalProps {
  isOpen: boolean;
  onClose: () => void;
}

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
