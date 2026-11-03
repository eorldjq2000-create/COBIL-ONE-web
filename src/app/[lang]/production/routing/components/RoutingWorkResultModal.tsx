import React, { useState } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import type { RoutingStep } from '@/hooks/useProductionRouting';

export interface WorkResultInput {
  stepId: string;
  goodQty: number;
  reworkQty: number;
  scrapQty: number;
  workerName: string;
  memo: string;
}

/** 작업 실적 등록 모달 (양품, 재작업, 폐기 분기) — 열릴 때 양품은 남은 수량(최대 10), 나머지는 0 */
interface Props {
  workModalStep: RoutingStep;
  defaultWorkerName: string;
  canWriteProduction: boolean;
  isSubmitting: boolean;
  onSubmit: (input: WorkResultInput) => Promise<void>;
  onClose: () => void;
}

export function RoutingWorkResultModal({ workModalStep, defaultWorkerName, canWriteProduction, isSubmitting, onSubmit, onClose }: Props) {
  const [goodQtyInput, setGoodQtyInput] = useState<number>(Math.min(10, workModalStep.totalQty - workModalStep.completedQty));
  const [reworkQtyInput, setReworkQtyInput] = useState<number>(0);
  const [scrapQtyInput, setScrapQtyInput] = useState<number>(0);
  const [workerNameInput, setWorkerNameInput] = useState<string>(defaultWorkerName);
  const [memoInput, setMemoInput] = useState<string>('');

  const handleRecordResult = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workModalStep.id) return;
    await onSubmit({
      stepId: workModalStep.id,
      goodQty: goodQtyInput,
      reworkQty: reworkQtyInput,
      scrapQty: scrapQtyInput,
      workerName: workerNameInput,
      memo: memoInput
    });
    onClose();
  };

  return (
        <ModalPortal>
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleRecordResult} className="w-full max-w-md bg-white dark:bg-slate-900 text-neutral-900 dark:text-white rounded-3xl border border-neutral-200 dark:border-neutral-800 p-6 space-y-4 shadow-2xl">
            <h3 className="font-extrabold text-base border-b border-neutral-100 dark:border-slate-800 pb-3">
              [{workModalStep.stationName}] 작업 실적 등록
            </h3>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-emerald-600 dark:text-emerald-400 mb-1">양품 수량 *</label>
                <input
                  type="number"
                  min="0"
                  required
                  value={goodQtyInput}
                  onChange={e => setGoodQtyInput(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl font-bold font-mono text-center text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-amber-600 dark:text-amber-400 mb-1">재작업(Rework)</label>
                <input
                  type="number"
                  min="0"
                  value={reworkQtyInput}
                  onChange={e => setReworkQtyInput(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl font-bold font-mono text-center text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-rose-600 dark:text-rose-400 mb-1">폐기(Scrap)</label>
                <input
                  type="number"
                  min="0"
                  value={scrapQtyInput}
                  onChange={e => setScrapQtyInput(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-xl font-bold font-mono text-center text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-neutral-500 mb-1">작업자명</label>
              <input
                type="text"
                value={workerNameInput}
                onChange={e => setWorkerNameInput(e.target.value)}
                placeholder="작업자 이름"
                className="w-full px-3 py-2 bg-neutral-50 dark:bg-slate-800 border border-neutral-200 dark:border-neutral-700 rounded-xl text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-neutral-500 mb-1">특이사항 / 불량 사유</label>
              <input
                type="text"
                value={memoInput}
                onChange={e => setMemoInput(e.target.value)}
                placeholder="예: 치수 공차 +0.05mm 초과로 재작업"
                className="w-full px-3 py-2 bg-neutral-50 dark:bg-slate-800 border border-neutral-200 dark:border-neutral-700 rounded-xl text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-bold text-neutral-400 hover:text-neutral-600"
              >
                취소
              </button>
              {canWriteProduction && (
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow disabled:opacity-50"
                >
                  {isSubmitting ? '등록 중...' : '실적 확정 저장'}
                </button>
              )}
            </div>
          </form>
        </div>
        </ModalPortal>
  );
}
