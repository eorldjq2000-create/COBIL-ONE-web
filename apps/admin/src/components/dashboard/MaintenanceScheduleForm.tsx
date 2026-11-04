'use client';

import { Plus } from 'lucide-react';

interface Props {
  startsAt: string;
  endsAt: string;
  message: string;
  noticeHours: number;
  onStartsAtChange: (val: string) => void;
  onEndsAtChange: (val: string) => void;
  onMessageChange: (val: string) => void;
  onNoticeHoursChange: (val: number) => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function MaintenanceScheduleForm({
  startsAt,
  endsAt,
  message,
  noticeHours,
  onStartsAtChange,
  onEndsAtChange,
  onMessageChange,
  onNoticeHoursChange,
  onSubmit,
}: Props) {
  return (
    <form onSubmit={onSubmit} className="p-3 bg-gray-50 dark:bg-neutral-800/50 rounded-lg space-y-3">
      <h3 className="text-sm font-bold text-gray-800 dark:text-gray-200 flex items-center gap-1">
        <Plus className="w-4 h-4" /> 새 점검 예약 추가
      </h3>
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div>
          <label className="block text-gray-600 dark:text-gray-400 mb-1">시작 시각 (KST)</label>
          <input
            type="datetime-local"
            value={startsAt}
            onChange={(e) => onStartsAtChange(e.target.value)}
            className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
            required
          />
        </div>
        <div>
          <label className="block text-gray-600 dark:text-gray-400 mb-1">종료 시각 (KST)</label>
          <input
            type="datetime-local"
            value={endsAt}
            onChange={(e) => onEndsAtChange(e.target.value)}
            className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
            required
          />
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 text-xs">
        <div className="col-span-2">
          <label className="block text-gray-600 dark:text-gray-400 mb-1">점검 안내 메시지</label>
          <input
            type="text"
            value={message}
            onChange={(e) => onMessageChange(e.target.value)}
            className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
          />
        </div>
        <div>
          <label className="block text-gray-600 dark:text-gray-400 mb-1">사전 공지 (시간 전)</label>
          <input
            type="number"
            min="0"
            value={noticeHours}
            onChange={(e) => onNoticeHoursChange(Number(e.target.value))}
            className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
          />
        </div>
      </div>
      <button
        type="submit"
        className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg transition-colors"
      >
        점검 예약 등록
      </button>
    </form>
  );
}
