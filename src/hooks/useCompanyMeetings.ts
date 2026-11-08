'use client';

import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { useCompanyEvents } from './useCompanyEvents';

export function useCompanyMeetings() {
  const { t } = useLanguage();
  const calendar = useCompanyEvents();
  const saveCompanyEvent = async (params: {
    editingEventId?: string | null; title: string; description: string; startDate: string;
    endDate: string; color: string; isMeetingRoom: boolean;
  }) => {
    if (params.isMeetingRoom) {
      toast.error(t('일정과 회의 자동 연결은 준비 중입니다.'));
      return false;
    }
    return calendar.saveEvent({ ...params, eventId: params.editingEventId });
  };
  return { saveCompanyEvent, deleteCompanyEvent: calendar.deleteEvent };
}
