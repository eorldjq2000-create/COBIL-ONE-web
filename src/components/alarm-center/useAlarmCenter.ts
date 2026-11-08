'use client';

import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useNotificationInbox } from './useNotificationInbox';
import type { Alarm } from './AlarmItemList';

export function useAlarmCenter() {
  const { appUser } = useAuth();
  const inbox = useNotificationInbox();
  const hasPermission = appUser?.role === 'master' || Boolean(appUser?.rank && ['부장', '이사', '대표'].includes(appUser.rank));
  const [localAlarms, setAlarms] = useState<Alarm[] | null>(null);
  const alarms: Alarm[] = inbox.notifications.map(row => ({
    id: row.id, type: row.notification_type, message: row.title + ' · ' + row.body,
    is_read: row.is_read, created_at: row.occurred_at,
  }));
  return {
    alarms: hasPermission ? localAlarms ?? alarms : [], setAlarms, dlqAlarms: [] as Alarm[], hasPermission,
    ...inbox,
  };
}
