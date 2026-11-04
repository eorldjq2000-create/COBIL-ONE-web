'use client';

import { useState } from 'react';
import { AlertTriangle, CalendarClock } from 'lucide-react';
import { MaintenanceScheduleModal } from './MaintenanceScheduleModal';

interface MaintenanceToggleButtonProps {
  isMaintenance: boolean;
  onToggle: () => Promise<void>;
}

export function MaintenanceToggleButton({ isMaintenance, onToggle }: MaintenanceToggleButtonProps) {
  const [isModalOpen, setIsModalOpen] = useState(false);

  return (
    <>
      <div className="flex items-center gap-2">
        <button
          onClick={onToggle}
          className={`flex items-center px-4 py-2 rounded-lg font-medium text-white transition-colors ${
            isMaintenance 
              ? 'bg-red-600 hover:bg-red-700' 
              : 'bg-gray-400 hover:bg-gray-500 dark:hover:bg-neutral-800'
          }`}
        >
          <AlertTriangle className="w-5 h-5 mr-2" />
          {isMaintenance ? '긴급 점검 모드 활성화됨' : '긴급 점검 모드 켜기'}
        </button>

        <button
          onClick={() => setIsModalOpen(true)}
          className="flex items-center px-3 py-2 rounded-lg font-medium text-gray-700 dark:text-gray-200 bg-gray-100 hover:bg-gray-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 transition-colors border border-gray-300 dark:border-neutral-700"
          title="점검 예약 및 고객 화면 미리보기"
        >
          <CalendarClock className="w-5 h-5 mr-1.5 text-blue-600 dark:text-blue-400" />
          점검 예약 및 미리보기
        </button>
      </div>

      {isModalOpen && (
        <MaintenanceScheduleModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          isMaintenance={isMaintenance}
        />
      )}
    </>
  );
}
