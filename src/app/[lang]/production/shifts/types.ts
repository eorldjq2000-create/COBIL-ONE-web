export type ShiftType = 'DAY' | 'NIGHT' | 'OFF';

export interface ShiftDefinition {
  type: ShiftType;
  name: string;
  checkIn: string; // HH:mm
  checkOut: string; // HH:mm (익일 퇴근인 경우 다음날 06:00 등)
  badgeColor: string;
}

export const SHIFT_TYPES: Record<ShiftType, ShiftDefinition> = {
  DAY: { type: 'DAY', name: '주간 (09:00~18:00)', checkIn: '09:00', checkOut: '18:00', badgeColor: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-400' },
  NIGHT: { type: 'NIGHT', name: '야간 (22:00~06:00)', checkIn: '22:00', checkOut: '06:00', badgeColor: 'bg-purple-100 text-purple-700 dark:bg-purple-950/40 dark:text-purple-400' },
  OFF: { type: 'OFF', name: '휴무 (OFF)', checkIn: '', checkOut: '', badgeColor: 'bg-gray-100 text-gray-600 dark:bg-neutral-800 dark:text-neutral-400' },
};
