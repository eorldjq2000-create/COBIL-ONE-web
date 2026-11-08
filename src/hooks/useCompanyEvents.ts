'use client';

import { toast } from 'sonner';
import { z } from 'zod';
import { useLanguage } from '@/contexts/LanguageContext';
import { useV2List } from '@/hooks/v2/useV2List';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { useCollaborationV2, v2Uuid } from '@/components/collaboration/CollaborationV2Provider';
import { toKstDateString } from '@/lib/kst';

export interface CalendarRow {
  id: string; organizer_id: string; title: string; starts_at: string; ends_at: string;
  visibility: string; status: string; row_version: number;
}
export interface CompanyEvent {
  id: string; title: string; description: string; date: string; end_date?: string;
  color: string; created_by: string; uid?: string; branch_id?: string;
  is_meeting?: boolean; meeting_id?: string; organizer_id?: string;
}
interface EventInput {
  eventId?: string | null; title: string; description?: string; startDate: string;
  endDate?: string; color?: string; branchId?: string;
}
const eventInput = z.object({
  organizer_id: v2Uuid, title: z.string().trim().min(1).max(2000),
  starts_at: z.iso.datetime({ offset: true }), ends_at: z.iso.datetime({ offset: true }),
  visibility: z.literal('COMPANY'),
}).strict();

export function useCompanyEvents() {
  const { t } = useLanguage();
  const scope = useCollaborationV2();
  const list = useV2List<CalendarRow>('calendar-events', { limit: 200 }, { ...scope.context, enabled: scope.ready });
  const write = useV2Mutation('calendar-events', scope.context);
  const realtimeError = useV2Realtime(scope.ready ? scope.context.companyId : null, ['calendar_event'], list.refetch);
  const rows = list.data ?? [];
  // 기존 달력 호출부의 모양을 유지한다. 설명은 미지원이며 색은 화면 장식이다.
  const allEvents: CompanyEvent[] = rows.map(row => ({
    id: row.id, title: row.title, description: '',
    date: row.starts_at ? toKstDateString(new Date(row.starts_at)) : '',
    end_date: row.ends_at ? toKstDateString(new Date(row.ends_at)) : undefined,
    color: 'purple', created_by: row.organizer_id, organizer_id: row.organizer_id,
  }));
  const events = allEvents.filter(event => rows.find(row => row.id === event.id)?.visibility === 'COMPANY');

  const saveEvent = async (values: EventInput) => {
    if (!scope.ready || write.loading) return false;
    if (values.description?.trim() || values.branchId) {
      toast.error(t('상세 내용·개별 지점 지정은 준비 중입니다.'));
      return false;
    }
    const endDate = values.endDate?.trim() ? values.endDate : values.startDate;
    const parsed = eventInput.safeParse({
      organizer_id: scope.memberId, title: values.title,
      starts_at: values.startDate + 'T00:00:00+09:00',
      ends_at: endDate + 'T23:59:59+09:00', visibility: 'COMPANY',
    });
    if (!parsed.success || endDate < values.startDate) {
      toast.error(t('제목과 시작·종료일을 확인하세요.'));
      return false;
    }
    try {
      if (values.eventId) {
        const row = rows.find(item => item.id === values.eventId);
        if (!row || row.status !== 'TENTATIVE') return false;
        await write.mutate({
          title: parsed.data.title, starts_at: parsed.data.starts_at, ends_at: parsed.data.ends_at,
          visibility: parsed.data.visibility, row_version: row.row_version,
        }, { id: row.id, method: 'PATCH' });
      } else {
        await write.mutate(parsed.data);
      }
      await list.refetch();
      return true;
    } catch { toast.error(t('일정 저장에 실패했습니다.')); return false; }
  };
  const deleteEvent = async (eventId: string) => {
    if (!scope.ready || write.loading || !rows.some(row => row.id === eventId) || !confirm(t('이 일정을 삭제하시겠습니까?'))) return false;
    try {
      await write.mutate({ reason: '사용자 일정 취소' }, { id: eventId, action: 'cancel' });
      await list.refetch();
      return true;
    } catch { toast.error(t('일정 삭제에 실패했습니다.')); return false; }
  };
  return {
    events, allEvents, rows, loadingEvents: scope.loading || list.loading,
    error: scope.error || list.error || realtimeError, refetch: list.refetch,
    saving: write.loading, saveEvent, deleteEvent,
  };
}
