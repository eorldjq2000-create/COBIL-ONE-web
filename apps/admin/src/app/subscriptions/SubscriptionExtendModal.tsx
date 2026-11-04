'use client';

interface SubscriptionExtendModalProps {
  isOpen: boolean;
  isProcessing: boolean;
  onClose: () => void;
  onExtend: (days: number) => void;
}

export function SubscriptionExtendModal({
  isOpen,
  isProcessing,
  onClose,
  onExtend,
}: SubscriptionExtendModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl w-full max-w-sm p-6 shadow-xl border border-neutral-200 dark:border-neutral-800 animate-in fade-in zoom-in-95 duration-200">
        <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-2">이용 기한 연장</h3>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">해당 고객에게 추가 서비스 일수를 부여합니다. 만료일이 자동으로 연장됩니다.</p>

        <div className="grid grid-cols-3 gap-3 mb-6">
          <button onClick={() => onExtend(7)} disabled={isProcessing} className="py-3 border border-blue-200 dark:border-blue-900 bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/20 dark:hover:bg-blue-900/40 text-blue-700 dark:text-blue-400 rounded-xl font-bold transition-colors disabled:opacity-50">
            +7일
          </button>
          <button onClick={() => onExtend(15)} disabled={isProcessing} className="py-3 border border-indigo-200 dark:border-indigo-900 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/20 dark:hover:bg-indigo-900/40 text-indigo-700 dark:text-indigo-400 rounded-xl font-bold transition-colors disabled:opacity-50">
            +15일
          </button>
          <button onClick={() => onExtend(30)} disabled={isProcessing} className="py-3 border border-purple-200 dark:border-purple-900 bg-purple-50 hover:bg-purple-100 dark:bg-purple-900/20 dark:hover:bg-purple-900/40 text-purple-700 dark:text-purple-400 rounded-xl font-bold transition-colors disabled:opacity-50">
            +30일
          </button>
        </div>

        <button 
          onClick={onClose}
          disabled={isProcessing}
          className="w-full py-2.5 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-medium rounded-xl transition-colors disabled:opacity-50"
        >
          취소
        </button>
      </div>
    </div>
  );
}
