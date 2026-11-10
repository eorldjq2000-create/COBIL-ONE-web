"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import ModalPortal from "@/components/common/ModalPortal";
import { X, Plus, Award } from "lucide-react";
import { toast } from "sonner";
import { toKstDateString } from "@/lib/kst";
import { v2List, v2Mutate } from "@/lib/v2/client";

export interface CalibrationRow {
  id?: string;
  instrument_code: string;
  calibrated_on: string;
  due_on: string;
  result: string;
  certificate_file_id?: string | null;
  created_at?: string;
}

interface Props {
  instrument: { code: string; name: string };
  onClose: () => void;
  onRecordAdded: () => void;
}

export function QmsCalibrationHistory({ instrument, onClose, onRecordAdded }: Props) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const companyId = appUser?.company_code || 'COMP-A';
  const [calibrations, setCalibrations] = useState<CalibrationRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [calibratedOn, setCalibratedOn] = useState(toKstDateString());
  const [dueOn, setDueOn] = useState(toKstDateString());
  const [result, setResult] = useState("PASS");
  const [submitting, setSubmitting] = useState(false);

  const tRef = useRef(t);
  tRef.current = t;

  const fetchCalibrations = useCallback(async () => {
    if (!instrument.code) return;
    setLoading(true);
    try {
      const res = await v2List<CalibrationRow>("calibrations", {}, { companyId });
      const matched = (res.rows || []).filter((r) => r.instrument_code === instrument.code);
      setCalibrations(matched);
    } catch {
      toast.error(tRef.current("교정 이력 조회에 실패했습니다."));
    } finally {
      setLoading(false);
    }
  }, [instrument.code, companyId]);

  useEffect(() => {
    fetchCalibrations();
  }, [fetchCalibrations]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!calibratedOn) return toast.error(t("교정일자를 선택해주세요."));
    if (!dueOn) return toast.error(t("차기 만기일을 선택해주세요."));
    setSubmitting(true);
    try {
      await v2Mutate('/api/v2/r/calibrations', {
        method: "POST",
        companyId,
        body: JSON.stringify({
          instrument_code: instrument.code,
          calibrated_on: calibratedOn,
          due_on: dueOn,
          result: result.toUpperCase(),
        }),
      });
      toast.success(t("교정 이력이 등록되었습니다."));
      setShowAddForm(false);
      onRecordAdded();
      fetchCalibrations();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t("교정 성적 등록에 실패했습니다.");
      toast.error(msg);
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
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">{t("교정일자")}</label>
                    <input type="date" value={calibratedOn} onChange={(e) => setCalibratedOn(e.target.value)} className="w-full text-xs p-1.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">{t("차기 만기일")}</label>
                    <input type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} className="w-full text-xs p-1.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">{t("교정 결과")}</label>
                    <select value={result} onChange={(e) => setResult(e.target.value)} className="w-full text-xs p-1.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900">
                      <option value="PASS">{t("합격(적합)")}</option>
                      <option value="ADJUSTED">{t("교정 후 합격")}</option>
                      <option value="FAIL">{t("불합격(부적합)")}</option>
                    </select>
                  </div>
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
                  <div key={c.id || `${c.instrument_code}-${c.calibrated_on}`} className="p-3 bg-neutral-50 dark:bg-neutral-800 rounded border border-neutral-200 dark:border-neutral-700 flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 text-xs font-semibold rounded ${c.result === "PASS" ? "bg-emerald-100 text-emerald-700" : c.result === "ADJUSTED" ? "bg-blue-100 text-blue-700" : "bg-rose-100 text-rose-700"}`}>
                          {c.result}
                        </span>
                        <span className="text-xs font-bold text-neutral-900 dark:text-white">{c.calibrated_on}</span>
                      </div>
                      <p className="text-xs text-neutral-500 mt-1">
                        {t("차기 만기일")}: {c.due_on} {c.certificate_file_id && `| 파일: ${c.certificate_file_id}`}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="p-2 text-xs text-neutral-500 bg-neutral-50 dark:bg-neutral-800/50 rounded border border-neutral-200 dark:border-neutral-700">
              {t("※ 교정 기관(vendor), 성적서 번호(certificate_no), 비고(note)는 자원 보강 준비 중입니다.")}
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
