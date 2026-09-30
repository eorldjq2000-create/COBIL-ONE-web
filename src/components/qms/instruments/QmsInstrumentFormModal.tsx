"use client";

import React, { useState, useEffect } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from "@/components/common/ModalPortal";
import { X, Check } from "lucide-react";
import { toast } from "sonner";

export interface InstrumentItem {
  id?: string;
  code: string;
  name: string;
  model?: string | null;
  serial?: string | null;
  location?: string | null;
  intervalMonths: number;
  status?: "active" | "retired";
  lastCalibratedAt?: string | null;
  nextDueAt?: string | null;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  instrument?: InstrumentItem | null;
}

export function QmsInstrumentFormModal({ isOpen, onClose, onSuccess, instrument }: Props) {
  const { t } = useLanguage();
  const isEdit = Boolean(instrument && instrument.id);

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [model, setModel] = useState("");
  const [serial, setSerial] = useState("");
  const [location, setLocation] = useState("");
  const [intervalMonths, setIntervalMonths] = useState(12);
  const [status, setStatus] = useState<"active" | "retired">("active");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (instrument) {
      setCode(instrument.code || "");
      setName(instrument.name || "");
      setModel(instrument.model || "");
      setSerial(instrument.serial || "");
      setLocation(instrument.location || "");
      setIntervalMonths(instrument.intervalMonths || 12);
      setStatus(instrument.status || "active");
    } else {
      setCode("");
      setName("");
      setModel("");
      setSerial("");
      setLocation("");
      setIntervalMonths(12);
      setStatus("active");
    }
  }, [instrument, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return toast.error(t("계측기명을 입력해주세요."));
    if (!isEdit && !code.trim()) return toast.error(t("관리번호를 입력해주세요."));

    setLoading(true);
    try {
      const url = "/api/qms/instruments";
      const method = isEdit ? "PATCH" : "POST";
      const payload = isEdit
        ? { id: instrument!.id, name, model, serial, location, intervalMonths, status }
        : { code, name, model, serial, location, intervalMonths };

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) return toast.error(t("계측기 저장에 실패했습니다."));
      toast.success(isEdit ? t("계측기 정보가 수정되었습니다.") : t("계측기가 등록되었습니다."));
      onSuccess();
      onClose();
    } catch {
      toast.error(t("계측기 저장 중 오류가 발생했습니다."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-neutral-900 rounded-xl max-w-md w-full shadow-2xl overflow-hidden border border-neutral-200 dark:border-neutral-800">
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200 dark:border-neutral-800">
          <h3 className="font-bold text-sm text-neutral-900 dark:text-white">
            {isEdit ? t("계측기 정보 수정") : t("신규 계측기 등록")}
          </h3>
          <button type="button" onClick={onClose} className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3">
          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">{t("관리번호")}</label>
            <input
              type="text"
              disabled={isEdit}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder={t("예: CAL-2026-001")}
              className="w-full text-xs p-2 rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">{t("계측기명")}</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("예: 디지털 버니어 캘리퍼스")}
              className="w-full text-xs p-2 rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">{t("모델명")}</label>
              <input type="text" value={model} onChange={(e) => setModel(e.target.value)} placeholder={t("예: CD-15AX")} className="w-full text-xs p-2 rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">{t("시리얼번호")}</label>
              <input type="text" value={serial} onChange={(e) => setSerial(e.target.value)} placeholder={t("예: SN-88219")} className="w-full text-xs p-2 rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">{t("보관 위치")}</label>
              <input type="text" value={location} onChange={(e) => setLocation(e.target.value)} placeholder={t("예: 품질검사실 A랙")} className="w-full text-xs p-2 rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">{t("교정 주기(월)")}</label>
              <input type="number" min={1} max={60} value={intervalMonths} onChange={(e) => setIntervalMonths(Number(e.target.value))} className="w-full text-xs p-2 rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800" />
            </div>
          </div>

          {isEdit && (
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">{t("상태")}</label>
              <select value={status} onChange={(e) => setStatus(e.target.value as any)} className="w-full text-xs p-2 rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800">
                <option value="active">{t("사용 중")}</option>
                <option value="retired">{t("폐기/퇴역")}</option>
              </select>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-neutral-200 dark:border-neutral-800">
            <button type="button" onClick={onClose} className="px-3 py-1.5 text-xs font-semibold rounded bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300">{t("취소")}</button>
            <button type="submit" disabled={loading} className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50">
              <Check className="w-4 h-4" />
              {t("저장")}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
