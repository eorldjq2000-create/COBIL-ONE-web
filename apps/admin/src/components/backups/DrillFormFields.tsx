'use client';

import React from 'react';

interface DrillFormFieldsProps {
  targetProject: string;
  setTargetProject: (v: string) => void;
  durationMin: number;
  setDurationMin: (v: number) => void;
  scope: string;
  setScope: (v: string) => void;
  result: 'OK' | 'PARTIAL' | 'FAIL';
  setResult: (v: 'OK' | 'PARTIAL' | 'FAIL') => void;
  notes: string;
  setNotes: (v: string) => void;
  evidenceUrl: string;
  setEvidenceUrl: (v: string) => void;
}

export function DrillFormFields({
  targetProject,
  setTargetProject,
  durationMin,
  setDurationMin,
  scope,
  setScope,
  result,
  setResult,
  notes,
  setNotes,
  evidenceUrl,
  setEvidenceUrl,
}: DrillFormFieldsProps) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block font-medium text-neutral-600 dark:text-neutral-400 mb-1">
            대상 시험 프로젝트
          </label>
          <input
            type="text"
            required
            value={targetProject}
            onChange={(e) => setTargetProject(e.target.value)}
            className="w-full px-3 py-2 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl"
          />
        </div>
        <div>
          <label className="block font-medium text-neutral-600 dark:text-neutral-400 mb-1">
            소요 시간 (분)
          </label>
          <input
            type="number"
            min="1"
            required
            value={durationMin}
            onChange={(e) => setDurationMin(Number(e.target.value))}
            className="w-full px-3 py-2 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl"
          />
        </div>
      </div>

      <div>
        <label className="block font-medium text-neutral-600 dark:text-neutral-400 mb-1">
          복원 대상 범위 (Scope)
        </label>
        <input
          type="text"
          required
          value={scope}
          onChange={(e) => setScope(e.target.value)}
          className="w-full px-3 py-2 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl"
        />
      </div>

      <div>
        <label className="block font-medium text-neutral-600 dark:text-neutral-400 mb-1">
          복구 연습 결과
        </label>
        <div className="flex gap-2">
          {(['OK', 'PARTIAL', 'FAIL'] as const).map((res) => (
            <button
              key={res}
              type="button"
              onClick={() => setResult(res)}
              className={`flex-1 py-1.5 rounded-xl font-bold border transition-colors ${
                result === res
                  ? res === 'OK'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : res === 'PARTIAL'
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-rose-600 text-white border-rose-600'
                  : 'bg-neutral-50 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700'
              }`}
            >
              {res}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="block font-medium text-neutral-600 dark:text-neutral-400 mb-1">
          점검 내용 및 특이사항
        </label>
        <textarea
          required
          rows={3}
          placeholder="샘플 회사 건수 대조 결과 및 복구 절차 상세를 입력하세요..."
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="w-full px-3 py-2 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl"
        />
      </div>

      <div>
        <label className="block font-medium text-neutral-600 dark:text-neutral-400 mb-1">
          증빙 URL (선택)
        </label>
        <input
          type="url"
          placeholder="https://..."
          value={evidenceUrl}
          onChange={(e) => setEvidenceUrl(e.target.value)}
          className="w-full px-3 py-2 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl"
        />
      </div>
    </>
  );
}
