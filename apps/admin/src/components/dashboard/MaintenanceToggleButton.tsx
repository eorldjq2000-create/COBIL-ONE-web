import { AlertTriangle } from 'lucide-react';

interface MaintenanceToggleButtonProps {
  isMaintenance: boolean;
  onToggle: () => Promise<void>;
}

export function MaintenanceToggleButton({ isMaintenance, onToggle }: MaintenanceToggleButtonProps) {
  return (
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
  );
}
