'use client';

import React, { useState, useEffect } from 'react';
import { Lock, ChevronDown, ChevronUp, AlertCircle } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import { apiFetch } from '@/lib/apiClient';
import { messageFor } from './filingErrors.logic';
import { G3, G4 } from './insuranceGuideText.logic';
import { canSubmit, buildFileBody, serverErrorsToRows, parseFilename, type ServerRowError } from './rrnEntry.logic';
import RrnEntryRow from './RrnEntryRow';
import FileDonePanel from './FileDonePanel';
import type { FilingBatchDetail } from '@/hooks/hr/useFilingBatchEditor';

interface RrnEntryDialogProps {
  isOpen: boolean; onClose: () => void; batch: FilingBatchDetail;
  onSuccess?: () => Promise<void> | void; submitGuide?: string[] | string;
}

export default function RrnEntryDialog({
  isOpen, onClose, batch, onSuccess, submitGuide,
}: RrnEntryDialogProps) {
  const { t } = useLanguage();
  const [values, setValues] = useState<Record<string, string>>({});
  const [serverErrors, setServerErrors] = useState<ServerRowError[]>([]);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [g4ConfirmOpen, setG4ConfirmOpen] = useState(false);
  const [doneInfo, setDoneInfo] = useState<{ filename: string; unverified: boolean } | null>(null);
  const [whyOpen, setWhyOpen] = useState(false);

  const activeLines = (batch?.lines || []).filter((l) => !l.excluded);

  const handleFinalClose = () => {
    setValues({});
    setServerErrors([]);
    setGeneralError(null);
    setG4ConfirmOpen(false);
    setDoneInfo(null);
    setWhyOpen(false);
    onClose();
  };

  const handleAttemptClose = () => {
    if (doneInfo) { handleFinalClose(); return; }
    const hasValues = Object.values(values).some((v) => v && v.length > 0);
    if (hasValues) setG4ConfirmOpen(true);
    else handleFinalClose();
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) handleAttemptClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, values, doneInfo]);

  const handleCreateFile = async () => {
    if (!canSubmit(activeLines, values)) return;
    setSubmitting(true); setGeneralError(null); setServerErrors([]);
    try {
      const body = buildFileBody(values, activeLines);
      const res = await apiFetch(`/api/hr/filing/batches/${batch.id}/file`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (res.status === 200) {
        const blob = await res.blob();
        const disposition = res.headers.get('Content-Disposition');
        const filename = parseFilename(disposition);
        const unverified = res.headers.get('X-Filing-Unverified') === '1';

        const downloadUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = downloadUrl; a.download = filename;
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        URL.revokeObjectURL(downloadUrl);

        setValues({});
        if (onSuccess) await onSuccess();
        setDoneInfo({ filename, unverified });
        return;
      }

      if (res.status === 422) {
        const errJson = await res.json().catch(() => ({}));
        setServerErrors(serverErrorsToRows(errJson.errors, batch.lines));
        return;
      }
      if (res.status === 409) {
        const errJson = await res.json().catch(() => ({}));
        setGeneralError(errJson.code === 'SOURCE_CHANGED'
          ? t('만드는 사이 정보가 바뀌었습니다. 다시 시도하세요')
          : messageFor(errJson.code || 'BATCH_CONFLICT'));
        return;
      }
      if (res.status === 503) {
        setGeneralError(t('접속 기록을 남기지 못해 파일을 드리지 않았습니다. 잠시 후 다시'));
        return;
      }
      const errJson = await res.json().catch(() => ({}));
      setGeneralError(messageFor(errJson.code || 'FAILED'));
    } catch {
      setGeneralError(t('파일 생성 중 오류가 발생했습니다'));
    } finally { setSubmitting(false); }
  };

  if (!isOpen) return null;

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-0 sm:p-4">
        <div className="w-full h-full sm:h-auto sm:max-h-[90vh] sm:max-w-2xl sm:rounded-2xl flex flex-col overflow-hidden text-xs bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-2xl">
          <div className="flex items-center justify-between p-4 border-b border-neutral-100 dark:border-neutral-800">
            <h2 className="text-sm font-bold text-neutral-800 dark:text-neutral-200">{t('파일 만들기 — 주민등록번호 입력')}</h2>
            <button type="button" onClick={handleAttemptClose} disabled={submitting} aria-label={t('닫기')} className="min-h-[44px] min-w-[44px] flex items-center justify-center text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200">✕</button>
          </div>

          {doneInfo ? (
            <FileDonePanel unverified={doneInfo.unverified} submitGuide={submitGuide} onRecreate={() => setDoneInfo(null)} onClose={handleFinalClose} />
          ) : (
            <>
              <div className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1">
                <div className="p-3.5 bg-blue-50/70 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900/60 rounded-xl space-y-2">
                  <div className="flex items-start gap-2 text-blue-900 dark:text-blue-200 font-semibold leading-relaxed">
                    <Lock className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                    <span>{t('저장하지 않습니다 · 창을 닫으면 지워집니다 · 이 창은 다른 사람이 보지 않는 곳에서 입력하세요')}</span>
                  </div>
                  <div>
                    <button type="button" onClick={() => setWhyOpen(!whyOpen)} className="min-h-[32px] inline-flex items-center gap-1 font-bold text-blue-600 dark:text-blue-400 hover:underline">
                      <span>{t('왜 저장하지 않나요?')}</span>
                      {whyOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                    {whyOpen && (
                      <div className="mt-1.5 pl-3 border-l-2 border-blue-300 dark:border-blue-700 space-y-1 text-neutral-600 dark:text-neutral-300 leading-relaxed">
                        <p>{t('왜 저장하지 않나요? 개인정보 보호를 위해 주민등록번호(외국인은 외국인등록번호)를 서버나 브라우저에 보관하지 않습니다.')}</p>
                        <p>{t('보관 시 암호화·관리 의무와 유출 위험이 생겨, 신고 파일 생성에 필요한 순간에만 입력받고 즉시 파기합니다.')}</p>
                      </div>
                    )}
                  </div>
                </div>

                {generalError && (
                  <div className="p-3 bg-rose-50 dark:bg-rose-950/20 border border-rose-200 text-rose-700 dark:text-rose-300 rounded-xl flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{generalError}</span>
                  </div>
                )}
                {serverErrors.length > 0 && (
                  <div className="p-3 bg-rose-50 dark:bg-rose-950/20 border border-rose-200 rounded-xl space-y-1">
                    {serverErrors.map((se, idx) => (
                      <div key={idx} className="text-rose-700 dark:text-rose-300 font-medium">✕ {se.row}행 {se.field} {se.message || se.code}</div>
                    ))}
                  </div>
                )}

                <div className="space-y-2">
                  {activeLines.map((line, idx) => (
                    <RrnEntryRow
                      key={line.uid} uid={line.uid} name={line.employee_name || ''} rowNumber={idx + 1}
                      value={values[line.uid] || ''} onChange={(val) => setValues((prev) => ({ ...prev, [line.uid]: val }))}
                      serverError={serverErrors.find((e) => e.row === idx + 1)?.message}
                    />
                  ))}
                </div>

                <div className="p-2.5 bg-neutral-50 dark:bg-neutral-800/40 rounded-xl text-neutral-500 text-[11px]">
                  ℹ {t('외국인은 외국인등록번호를 같은 칸에 입력합니다.')}
                </div>
              </div>

              <div className="p-4 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-3 bg-neutral-50/50 dark:bg-neutral-900/50">
                <button type="button" onClick={handleAttemptClose} disabled={submitting} className="min-h-[44px] px-4 font-semibold text-neutral-600 hover:text-neutral-800 dark:text-neutral-300 dark:hover:text-white">{t('취소')}</button>
                <button type="button" onClick={handleCreateFile} disabled={submitting || !canSubmit(activeLines, values)} className="min-h-[44px] px-5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl disabled:opacity-40 flex items-center gap-2">
                  {submitting ? t('만드는 중...') : t('파일 만들기')}
                </button>
              </div>
            </>
          )}

          {g4ConfirmOpen && (
            <div className="fixed inset-0 z-60 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="w-full max-w-sm rounded-2xl p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 space-y-4 shadow-2xl">
                <h3 className="font-bold text-sm text-neutral-800 dark:text-neutral-200">{t('입력한 주민번호가 지워집니다. 닫을까요?')}</h3>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setG4ConfirmOpen(false)} className="min-h-[44px] px-4 font-semibold text-neutral-600 dark:text-neutral-300 hover:text-neutral-800">{t('계속 입력')}</button>
                  <button type="button" onClick={handleFinalClose} className="min-h-[44px] px-4 font-bold bg-rose-600 text-white rounded-xl">{t('닫기')}</button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </ModalPortal>
  );
}
