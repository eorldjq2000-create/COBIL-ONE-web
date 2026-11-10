'use client';

import { useRef } from 'react';
import { z } from 'zod';
import { useV2Item } from '@/hooks/v2/useV2Item';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { useCollaborationV2, v2Uuid } from '@/components/collaboration/CollaborationV2Provider';
import { useMeetingMessages } from './meetingRoom/useMeetingMessages';
import { useMeetingAiSummary } from './meetingRoom/useMeetingAiSummary';
import type { Meeting, Message } from './meetingRoom/types';

export type { Meeting, Message };
const editSchema = z.object({
  title: z.string().trim().min(1).max(2000), minutes: z.string().trim().min(1).max(2000).nullable(),
  row_version: z.number().int().positive(),
}).strict();

export function useMeetingRoom(meetingId: string) {
  const scope = useCollaborationV2();
  const validId = v2Uuid.safeParse(meetingId).success;
  const item = useV2Item<Meeting>('meetings', meetingId, { ...scope.context, enabled: scope.ready && validId });
  const write = useV2Mutation<Meeting>('meetings', scope.context);
  const realtimeError = useV2Realtime(scope.ready ? scope.context.companyId : null, ['meeting'], item.refetch);
  const meeting = item.data;
  const messages: Message[] = [];
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messaging = useMeetingMessages({ meetingId, meeting });
  const summary = useMeetingAiSummary({ meetingId, messages });
  const statusKeyRef = useRef(crypto.randomUUID());
  const minutesKeyRef = useRef(crypto.randomUUID());

  const changeStatus = async (from: string, to: string) => {
    if (!scope.ready || write.loading || meeting?.status !== from) return false;
    try {
      await write.mutate(
        { from, to },
        { id: meetingId, action: 'transition', headers: { 'Idempotency-Key': statusKeyRef.current } }
      );
      statusKeyRef.current = crypto.randomUUID();
      await item.refetch();
      return true;
    } catch { return false; }
  };
  const saveMinutes = async (title: string, minutes: string) => {
    if (!scope.ready || !meeting || meeting.status === 'FINALIZED' || write.loading) return false;
    const input = editSchema.safeParse({ title, minutes: minutes.trim() ? minutes : null, row_version: meeting.row_version });
    if (!input.success) return false;
    try {
      await write.mutate(
        input.data,
        { id: meetingId, method: 'PATCH', headers: { 'Idempotency-Key': minutesKeyRef.current } }
      );
      minutesKeyRef.current = crypto.randomUUID();
      await item.refetch();
      return true;
    } catch { return false; }
  };
  return {
    meeting, messages, messagesEndRef, isLoading: scope.loading || item.loading,
    error: scope.error || item.error || realtimeError || (!validId ? new Error('INVALID_MEETING_ID') : null),
    saving: write.loading, refetch: item.refetch, saveMinutes,
    isSending: messaging.isSending, sendMessage: messaging.sendMessage, uploadImage: messaging.uploadImage,
    isSummarizing: summary.isSummarizing, summarizeMeeting: summary.summarizeMeeting,
    startMeeting: () => changeStatus('SCHEDULED', 'IN_PROGRESS'),
    endMeeting: () => changeStatus('IN_PROGRESS', 'FINALIZED'),
  };
}
