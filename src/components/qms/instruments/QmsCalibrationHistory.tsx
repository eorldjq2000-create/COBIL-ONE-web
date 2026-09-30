"use client";

import React, { useState, useEffect } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from "@/components/common/ModalPortal";
import { X, Plus, Award } from "lucide-react";
import { toast } from "sonner";
import { formatKstDate, toKstDateString } from "@/lib/kst";
import type { InstrumentItem } from "./QmsInstrumentFormModal";

interface Props {
  instrument: InstrumentItem;
  onClose: () => void;
  onRecordAdded: () => void;
}

export function QmsCalibrationHistory({ instrument, onClose, onRecordAdded }: Props) {
  const { t } = useLanguage();
  const [calibrations, setCalibrations] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [calibratedAt, setCalibratedAt] = useState(toKstDateString());
  const [result, setResult] = useState<"pass" | "fail" | "adjusted">("pass");
  const [certificateNo, setCertificateNo] = useState("");
  const [vendor, setVendor] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const fetchCalibrations = async () => {
    if (!instrument.id) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/qms/instruments/calibrations?instrumentId=${instrument.id}`);
      if (res.ok) {
        const data = await res.json();
        setCalibrations(data.calibrations || []);
      }
    } catch {
      toast.error(t("교정 이력 조회에 실패했습니다."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCalibrations();
  }, [instrument.id]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!calibratedAt) return toast.error(t("교정일자를 선택해주세요."));
    setSubmitting(true);
    try {
      const res = await fetch("/api/qms/instruments/calibrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instrumentId: instrument.id, calibratedAt, result, certificateNo, vendor, note }),
      });
      if (!res.ok) return toast.error(t("교정 성적 등록에 실패했습니다."));
      toast.success(t("교정 이력이 등록되었습니다."));
      setShowAddForm(false);
      setCertificateNo("");
      setVendor("");
      setNote("");
      fetchCalibrations();
      onRecordAdded();
    } catch {
      toast.error(t("교정 이력 등록 중 오류가 발생했습니다."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-neutral-900 rounded-xl max-w-2xl w-full shadow-2xl overflow-hidden border border-neutral-200 dark:border-neutral-800 flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200 dark:border-neutral-800">
          <div>
            <div className="flex items-center gap-2">
              <Award className="w-5 h-5 text-indigo-600" />
              <h3 className="font-bold text-sm text-neutral-900 dark:text-white">{instrument.name} ({instrument.code})</h3>
            </div>
            <p className="text-xs text-neutral-500 mt-0.5">{t("교정 이력 및 차기 만기일 추적 관리")}</p>
          </div>
          <button type="button" onClick={onClose} className="text-neutral-400 hover:text-neutral-600"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          <div className="flex justify-between items-center">
            <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">{t("교정 이력 목록")} ({calibrations.length})</span>
            <button
              type="button"
              onClick={() => setShowAddForm(!showAddForm)}
              className="flex items-center gap-1 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white px-2.5 py-1.5 rounded"
            >
              <Plus className="w-3.5 h-3.5" />
              {showAddForm ? t("닫기") : t("+ 교정 성적 등록")}
            </button>
          </div>

          {showAddForm && (
            <form onSubmit={handleAdd} className="p-3 bg-neutral-50 dark:bg-neutral-800 rounded-lg border border-neutral-200 dark:border-neutral-700 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">{t("교정일자")}</label>
                  <input type="date" value={calibratedAt} onChange={(e) => setCalibratedAt(e.target.value)} className="w-full text-xs p-1.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">{t("교정 결과")}</label>
                  <select value={result} onChange={(e) => setResult(e.target.value as any)} className="w-full text-xs p-1.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900">
                    <option value="pass">{t("합격(적합)")}</option>
                    <option value="adjusted">{t("교정 후 합격")}</option>
                    <option value="fail">{t("불합격(부적합)")}</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">{t("성적서 번호")}</label>
                  <input type="text" value={certificateNo} onChange={(e) => setCertificateNo(e.target.value)} placeholder={t("예: CERT-2026-098")} className="w-full text-xs p-1.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">{t("교정 기관")}</label>
                  <input type="text" value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder={t("예: 한국표준과학연구원")} className="w-full text-xs p-1.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">{t("비고")}</label>
                <input type="text" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("특이사항 기재")} className="w-full text-xs p-1.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900" />
              </div>
              <div className="flex justify-end pt-1">
                <button type="submit" disabled={submitting} className="text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded disabled:opacity-50">{t("교정 성적 저장")}</button>
              </div>
            </form>
          )}

          {loading ? (
            <p className="text-xs text-neutral-500 text-center py-6">{t("로딩 중...")}</p>
          ) : calibrations.length === 0 ? (
            <p className="text-xs text-neutral-500 text-center py-6">{t("등록된 교정 이력이 없습니다.")}</p>
          ) : (
            <div className="space-y-2">
              {calibrations.map((c) => (
                <div key={c.id} className="p-3 bg-neutral-50 dark:bg-neutral-800 rounded border border-neutral-200 dark:border-neutral-700 flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className={`px-2 py-0.5 text-xs font-semibold rounded ${c.result === "pass" ? "bg-emerald-100 text-emerald-700" : c.result === "adjusted" ? "bg-blue-100 text-blue-700" : "bg-rose-100 text-rose-700"}`}>
                        {c.result === "pass" ? t("합격") : c.result === "adjusted" ? t("교정후합격") : t("불합격")}
                      </span>
                      <span className="text-xs font-bold text-neutral-900 dark:text-white">{formatKstDate(c.calibratedAt)}</span>
                    </div>
                    <p className="text-xs text-neutral-500 mt-1">
                      {c.certificateNo && `${c.certificateNo} | `}{c.vendor || t("자체교정")}{c.note && ` - ${c.note}`}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
