import { KST_OFFSET_MS } from '@/lib/kst';
import { HelpdeskPriority, SlaStatus } from './types';
import { DEFAULT_SLA_HOURS } from './constants';

export interface SlaConfig {
  startHour?: number; // 기본 9시
  endHour?: number;   // 기본 18시
}

function isWeekendKst(kstDate: Date): boolean {
  const day = kstDate.getUTCDay();
  return day === 0 || day === 6;
}

function advanceToNextBusinessDayMorning(
  kstDate: Date,
  startHour: number
): void {
  kstDate.setUTCDate(kstDate.getUTCDate() + 1);
  kstDate.setUTCHours(startHour, 0, 0, 0);
  while (isWeekendKst(kstDate)) {
    kstDate.setUTCDate(kstDate.getUTCDate() + 1);
  }
}

export function calculateSlaDue(
  startDate: Date = new Date(),
  priority: HelpdeskPriority,
  config: SlaConfig = {}
): Date {
  const startHour = config.startHour ?? 9;
  const endHour = config.endHour ?? 18;
  const hoursPerDay = endHour - startHour;
  let remainingHours = DEFAULT_SLA_HOURS[priority] || 24;

  const kst = new Date(startDate.getTime() + KST_OFFSET_MS);

  if (isWeekendKst(kst)) {
    while (isWeekendKst(kst)) {
      kst.setUTCDate(kst.getUTCDate() + 1);
    }
    kst.setUTCHours(startHour, 0, 0, 0);
  } else if (kst.getUTCHours() < startHour) {
    kst.setUTCHours(startHour, 0, 0, 0);
  } else if (kst.getUTCHours() >= endHour) {
    advanceToNextBusinessDayMorning(kst, startHour);
  }

  while (remainingHours > 0) {
    const currentHour = kst.getUTCHours();
    const currentMinute = kst.getUTCMinutes();
    const currentSecond = kst.getUTCSeconds();
    const hoursLeftToday =
      endHour - currentHour - currentMinute / 60 - currentSecond / 3600;

    if (remainingHours <= hoursLeftToday) {
      const addMs = Math.round(remainingHours * 3600 * 1000);
      kst.setTime(kst.getTime() + addMs);
      remainingHours = 0;
    } else {
      remainingHours -= hoursLeftToday;
      advanceToNextBusinessDayMorning(kst, startHour);
      if (remainingHours > hoursPerDay) {
        const fullDays = Math.floor(remainingHours / hoursPerDay);
        for (let d = 0; d < fullDays; d++) {
          advanceToNextBusinessDayMorning(kst, startHour);
        }
        remainingHours -= fullDays * hoursPerDay;
      }
    }
  }

  return new Date(kst.getTime() - KST_OFFSET_MS);
}

export function getSlaStatus(
  slaDueIso: string,
  resolvedAtIso?: string,
  now: Date = new Date()
): SlaStatus {
  const dueTime = new Date(slaDueIso).getTime();

  if (resolvedAtIso) {
    const resolvedTime = new Date(resolvedAtIso).getTime();
    return resolvedTime <= dueTime ? 'MET' : 'BREACHED';
  }

  const nowTime = now.getTime();
  if (nowTime > dueTime) {
    return 'BREACHED';
  }

  const twoHoursMs = 2 * 3600 * 1000;
  if (dueTime - nowTime <= twoHoursMs) {
    return 'APPROACHING';
  }

  return 'ON_TRACK';
}

export function formatSlaRemaining(
  slaDueIso: string,
  now: Date = new Date()
): string {
  const diffMs = new Date(slaDueIso).getTime() - now.getTime();
  const isPast = diffMs < 0;
  const absMin = Math.round(Math.abs(diffMs) / (60 * 1000));
  const hours = Math.floor(absMin / 60);
  const minutes = absMin % 60;

  if (isPast) {
    if (hours > 24) return `${Math.floor(hours / 24)}일 초과`;
    if (hours > 0) return `${hours}시간 초과`;
    return `${minutes}분 초과`;
  }

  if (hours > 24) return `${Math.floor(hours / 24)}일 남음`;
  if (hours > 0) return `${hours}시간 ${minutes}분 남음`;
  return `${minutes}분 남음`;
}
