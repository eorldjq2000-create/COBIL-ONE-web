import { useState } from 'react';
import { X, RefreshCw, AlertTriangle } from 'lucide-react';

interface RevenueRecalculateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRecalculate: (reason: string, month?: string) => Promise<boolean>;
  currentMonth: string;
  isRecalculating: boolean;
}

export function RevenueRecalculateModal({
  isOpen,
  onClose,
  onRecalculate,
  currentMonth,
  isRecalculating,
}: RevenueRecalculateModalProps) {
  const [month, setMonth] = useState<string>(currentMonth);
  const [reason, setReason] = useState<string>('');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 5) return;
    const ok = await onRecalculate(reason, month || undefined);
    if (ok) {
      setReason('');
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-xl max-w-md w-full overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <RefreshCw className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h3 className="font-bold text-neutral-900 dark:text-white">
              매출 지표 재계산 (슈퍼관리자)
            </h3>
          </div>
          <button
            onClick={onClose}
            disabled={isRecalculating}
            className="p-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-xl flex gap-3 text-xs text-amber-800 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
            <div>
              확정된 과거 월 재계산은 공식 재무·감사 사유가 필수이며, 모든 재계산 행위는 관리자 감사 로그(AdminLogs)에 영구 기록됩니다.
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
              대상 년월 (YYYYMM)
            </label>
            <input
              type="text"
              value={month}
              onChange={(e) => setMonth(e.target.value.trim())}
              placeholder="예: 202611"
              maxLength={6}
              disabled={isRecalculating}
              className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
              재계산 사유 (최소 5자 이상 필수)
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="예: 11월 결제 누락건 소급 반영 및 환불 데이터 재집계"
              disabled={isRecalculating}
              className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <span className="text-[11px] text-neutral-400 mt-1 block">
              {reason.trim().length}/5자 이상
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isRecalculating}
              className="px-4 py-2 text-sm rounded-xl border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-300 transition-colors"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={isRecalculating || reason.trim().length < 5}
              className="px-4 py-2 text-sm font-medium rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white transition-colors flex items-center gap-2"
            >
              {isRecalculating && <RefreshCw className="w-4 h-4 animate-spin" />}
              {isRecalculating ? '재계산 중...' : '재계산 실행'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
