"use client";

import React, { useState } from 'react';
import { ShieldAlert, KeyRound, X } from 'lucide-react';
import { useBypassRouting } from '@/hooks/useBypassRouting';
import ModalPortal from '@/components/common/ModalPortal';
import { useLocalizedRouter } from '@/hooks/useLocalizedRouter';
import { useLanguage } from '@/contexts/LanguageContext';

interface RoutingBypassModalProps {
  isOpen: boolean;
  onClose: () => void;
  workOrderId: string;
  stationName: string;
  onSuccess?: () => void;
}

export function RoutingBypassModal({
  isOpen,
  onClose,
  workOrderId,
  stationName,
  onSuccess,
}: RoutingBypassModalProps) {
  const { t } = useLanguage();
  const router = useLocalizedRouter();
  const { loading, handleBypassRequest } = useBypassRouting();
  const [reasonCode, setReasonCode] = useState("MACHINE_ERROR");
  const [workerId, setWorkerId] = useState("");
  const [workerPin, setWorkerPin] = useState("");
  const [managerId, setManagerId] = useState("");
  const [managerPin, setManagerPin] = useState("");
  const [comments, setComments] = useState("");
  const [noPinErrorMsg, setNoPinErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNoPinErrorMsg(null);

    const result = await handleBypassRequest({
      work_order_id: workOrderId,
      reason_code: reasonCode,
      worker_id: workerId,
      worker_pin: workerPin,
      manager_id: managerId,
      manager_pin: managerPin,
      comments: comments || `${stationName} ${t('공정 긴급 우회')}`,
    });

    if (result.success) {
      if (onSuccess) onSuccess();
      onClose();
    } else if (result.reason === 'NO_PIN_SET') {
      setNoPinErrorMsg(result.error || t("PIN이 설정되지 않은 직원이 있습니다. 설정 화면에서 PIN을 등록해주세요."));
    }
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl p-6 max-w-md w-full shadow-2xl relative border border-rose-100 dark:border-rose-950">
        <button onClick={onClose} className="absolute top-4 right-4 text-neutral-400 hover:text-neutral-600">
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-4">
          <div className="p-2.5 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 rounded-xl">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-neutral-900 dark:text-white">{t("공정 긴급 우회 승인 (2인 서명)")}</h2>
            <p className="text-xs text-neutral-400">{stationName} · {t("담당자 + 공장장(QA) 책임소재 이중 PIN 승인")}</p>
          </div>
        </div>

        {noPinErrorMsg && (
          <div className="mb-4 p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-xl space-y-2">
            <p className="text-xs font-bold text-amber-800 dark:text-amber-300 whitespace-pre-line">
              ⚠️ {noPinErrorMsg}
            </p>
            <button
              type="button"
              onClick={() => { router.push('/settings?tab=security'); }}
              className="w-full py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-lg transition"
            >
              {t("설정 화면(PIN 등록)으로 이동하기")}
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="routingbypassmodal-select-1" className="block text-xs font-bold text-neutral-500 mb-1">{t("우회 사유 코드")}</label>
            <select id="routingbypassmodal-select-1"
              value={reasonCode}
              onChange={(e) => setReasonCode(e.target.value)}
              className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl text-xs font-bold"
            >
              <option value="MACHINE_ERROR">{t("설비 장애 / 기계 오작동")}</option>
              <option value="URGENT_ORDER">{t("긴급 납기 지시")}</option>
              <option value="MATERIAL_DEFECT">{t("원자재 품질 결함")}</option>
              <option value="SAFETY_HAZARD">{t("안전 위험 / 작업중지")}</option>
            </select>
          </div>

          {/* 1차: 실무 담당 작업자 서명 */}
          <div className="p-3 bg-slate-50 dark:bg-neutral-800/60 rounded-xl border border-slate-200 dark:border-neutral-700 space-y-2">
            <span className="text-[11px] font-extrabold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider block">{t("1차: 실무 담당 작업자 PIN")}</span>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={workerId}
                onChange={(e) => setWorkerId(e.target.value)}
                placeholder={t("작업자 ID (예: WRK-101)")}
                className="w-full px-3 py-1.5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg text-xs font-bold"
              />
              <div className="relative">
                <input
                  type="password"
                  maxLength={6}
                  value={workerPin}
                  onChange={(e) => setWorkerPin(e.target.value)}
                  placeholder={t("작업자 PIN")}
                  className="w-full px-3 py-1.5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg text-xs font-bold pl-8"
                />
                <KeyRound className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-2" />
              </div>
            </div>
          </div>

          {/* 2차: 승인 공장장 / QA 서명 */}
          <div className="p-3 bg-rose-50/50 dark:bg-rose-950/20 rounded-xl border border-rose-200 dark:border-rose-900/50 space-y-2">
            <span className="text-[11px] font-extrabold text-rose-600 dark:text-rose-400 uppercase tracking-wider block">{t("2차: 공장장/QA 책임자 PIN")}</span>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={managerId}
                onChange={(e) => setManagerId(e.target.value)}
                placeholder={t("공장장 ID (예: MGR-001)")}
                className="w-full px-3 py-1.5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg text-xs font-bold"
              />
              <div className="relative">
                <input
                  type="password"
                  maxLength={6}
                  value={managerPin}
                  onChange={(e) => setManagerPin(e.target.value)}
                  placeholder={t("공장장 PIN")}
                  className="w-full px-3 py-1.5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg text-xs font-bold pl-8"
                />
                <KeyRound className="w-3.5 h-3.5 text-rose-400 absolute left-2.5 top-2" />
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="routingbypassmodal-textarea-2" className="block text-xs font-bold text-neutral-500 mb-1">{t("우회 상세 사유 및 비고")}</label>
            <textarea id="routingbypassmodal-textarea-2"
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              placeholder={t("긴급 우회 사유를 구체적으로 입력하세요.")}
              rows={2}
              className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl text-xs font-bold"
            />
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 text-neutral-600 dark:text-neutral-300 font-bold rounded-xl text-xs"
            >
              {t("취소")}
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs transition disabled:opacity-50"
            >
              {loading ? t("서명 검증 중...") : t("긴급 우회 승인 서명")}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
