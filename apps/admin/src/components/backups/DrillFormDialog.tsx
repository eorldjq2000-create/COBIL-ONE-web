'use client';

import React, { useState } from 'react';
import { X, Save, Loader2 } from 'lucide-react';
import { DrillChecklistSection } from './DrillChecklistSection';
import { DrillFormFields } from './DrillFormFields';

interface DrillFormDialogProps {
  isOpen: boolean;
  currentQuarter: string;
  token: string | null;
  onClose: () => void;
  onSuccess: () => void;
}

export function DrillFormDialog({
  isOpen,
  currentQuarter,
  token,
  onClose,
  onSuccess,
}: DrillFormDialogProps) {
  const [checklist, setChecklist] = useState<boolean[]>([false, false, false, false, false]);
  const [scope, setScope] = useState('전체 컬렉션 (Users, Companies, Lists 등)');
  const [targetProject, setTargetProject] = useState('cobilone-drill-recovery');
  const [durationMin, setDurationMin] = useState(25);
  const [result, setResult] = useState<'OK' | 'PARTIAL' | 'FAIL'>('OK');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const toggleChecklist = (index: number) => {
    setChecklist((prev) => {
      const next = [...prev];
      next[index] = !next[index];
      return next;
    });
  };

  const allChecked = checklist.every(Boolean);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allChecked) {
      setErrorMsg('5가지 점검 절차를 모두 완료하고 체크해주세요.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/admin/restore-drills', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          quarter: currentQuarter,
          scope,
          target_project: targetProject,
          duration_min: Number(durationMin),
          result,
          evidence_url: evidenceUrl ? evidenceUrl.trim() : null,
          notes: notes.trim(),
          checklist,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || '저장에 실패했습니다.');
      }

      onSuccess();
      onClose();
    } catch {
      setErrorMsg('복구 연습 기록 저장 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200 dark:border-neutral-800 shadow-2xl max-w-xl w-full p-6 max-h-[90vh] overflow-y-auto space-y-5 animate-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-3">
          <h2 className="text-lg font-bold text-neutral-900 dark:text-white">
            분기 복구 연습 기록 ({currentQuarter})
          </h2>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 text-xs">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <DrillChecklistSection checklist={checklist} onToggle={toggleChecklist} />

          <DrillFormFields
            targetProject={targetProject}
            setTargetProject={setTargetProject}
            durationMin={durationMin}
            setDurationMin={setDurationMin}
            scope={scope}
            setScope={setScope}
            result={result}
            setResult={setResult}
            notes={notes}
            setNotes={setNotes}
            evidenceUrl={evidenceUrl}
            setEvidenceUrl={setEvidenceUrl}
          />

          <div className="flex justify-end gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={loading || !allChecked}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-medium disabled:opacity-50 transition-colors shadow-sm"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              기록 저장 (불변)
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
