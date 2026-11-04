'use client';

import { useState } from 'react';
import { Calendar, ShieldAlert } from 'lucide-react';
import { MaintenanceScheduleModal } from './MaintenanceScheduleModal';

interface Props {
  isMaintenance: boolean;
  onToggleMaintenance?: () => Promise<void>;
}

export function MaintenanceScheduleCard({ isMaintenance, onToggleMaintenance }: Props) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="p-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl shadow-sm flex items-center justify-between">
      <div className="flex items-center gap-3">
        <div className={`p-2.5 rounded-lg ${isMaintenance ? 'bg-red-100 text-red-600' : 'bg-blue-100 text-blue-600'}`}>
          {isMaintenance ? <ShieldAlert className="w-5 h-5" /> : <Calendar className="w-5 h-5" />}
        </div>
        <div>
          <h3 className="text-sm font-bold text-gray-900 dark:text-white">시스템 점검 관리</h3>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {isMaintenance ? '현재 긴급 점검 모드가 활성화되어 있습니다.' : '점검 일정 예약 및 사전 배너 미리보기를 관리합니다.'}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {onToggleMaintenance && (
          <button
            onClick={onToggleMaintenance}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg text-white transition-colors ${
              isMaintenance ? 'bg-red-600 hover:bg-red-700' : 'bg-gray-500 hover:bg-gray-600'
            }`}
          >
            {isMaintenance ? '긴급 점검 해제' : '긴급 점검 켜기'}
          </button>
        )}
        <button
          onClick={() => setIsOpen(true)}
          className="px-3 py-1.5 text-xs font-bold rounded-lg border border-gray-300 dark:border-neutral-700 bg-gray-50 hover:bg-gray-100 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-gray-700 dark:text-gray-200"
        >
          예약 및 미리보기
        </button>
      </div>

      {isOpen && (
        <MaintenanceScheduleModal
          isOpen={isOpen}
          onClose={() => setIsOpen(false)}
          isMaintenance={isMaintenance}
        />
      )}
    </div>
  );
}
