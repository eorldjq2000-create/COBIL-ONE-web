"use client";

import React, { useState, useEffect } from 'react';
import { ShieldAlert, Clock } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import { useAuth } from '@/contexts/AuthContext';
import { useClockInGps } from '@/hooks/useClockInGps';
import { toast } from 'sonner';

interface QuickModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function MobileClockInModal({ isOpen, onClose }: QuickModalProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const companyCode = appUser?.company_code ?? undefined;
  const userUid = appUser?.uid ?? undefined;

  const { branches, loading, executeClockIn } = useClockInGps(companyCode, userUid);
  const [selectedBranch, setSelectedBranch] = useState<string>('');
  const [overrideReason, setOverrideReason] = useState('연장 근무');
  const [gpsError, setGpsError] = useState(false);

  useEffect(() => {
    if (branches.length > 0 && !selectedBranch) {
      setSelectedBranch(branches[0].id);
    }
  }, [branches, selectedBranch]);

  if (!isOpen) return null;

  const handleClockInSubmit = async () => {
    try {
      setGpsError(false);
      await executeClockIn(overrideReason, selectedBranch);
      toast.success(t('정상적으로 출퇴근 체크가 완료되었습니다.'));
      onClose();
    } catch (err) {
      console.error(err);
      setGpsError(true);
      toast.error(t('출퇴근 기록에 실패했습니다. 지점과 사유를 확인해 주세요.'));
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
        <div className="w-full max-w-sm bg-[#121318] text-white rounded-3xl border border-white/10 p-6 space-y-4 shadow-2xl">
          <div className="flex justify-between items-center border-b border-white/10 pb-3">
            <h3 className="font-bold text-sm flex items-center gap-2">
              <Clock className="w-4 h-4 text-blue-400" />
              {t('스마트 출퇴근 체크')}
            </h3>
            <button onClick={onClose} className="p-1 text-neutral-400 hover:text-white">
              ✕
            </button>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label
                htmlFor="mobileclockinmodal-select-1"
                className="text-neutral-400 block mb-1 font-bold"
              >
                {t('소속 사업장 지점 선택')}
              </label>
              <select
                id="mobileclockinmodal-select-1"
                value={selectedBranch}
                onChange={(e) => setSelectedBranch(e.target.value)}
                className="w-full p-3 bg-neutral-900 border border-white/10 rounded-xl text-white outline-none focus:border-blue-500 font-bold"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="mobileclockinmodal-input-2"
                className="text-neutral-400 block mb-1 font-bold"
              >
                {t('근무/연장 사유')}
              </label>
              <input
                id="mobileclockinmodal-input-2"
                type="text"
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                className="w-full p-3 bg-neutral-900 border border-white/10 rounded-xl text-white outline-none focus:border-blue-500"
              />
            </div>

            {gpsError && (
              <div className="p-3 bg-amber-500/10 border border-amber-500/20 text-amber-400 rounded-xl flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{t('선택한 사업장과 사유로 출퇴근이 기록됩니다.')}</span>
              </div>
            )}

            <button
              onClick={handleClockInSubmit}
              disabled={loading}
              className="w-full py-3.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl shadow-lg transition-colors mt-2"
            >
              {loading ? t('출퇴근 체크 중...') : t('출퇴근 체크')}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
