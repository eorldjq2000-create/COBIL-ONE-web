'use client';

import { useCallback } from 'react';
import type { Message } from './types';

interface UseMeetingAiSummaryProps {
  meetingId: string; messages: Message[]; company_code?: string;
  apiFetch?: (url: string, init?: RequestInit) => Promise<Response>;
}
export function useMeetingAiSummary(_props: UseMeetingAiSummaryProps) {
  const unavailable = useCallback(async () => false, []);
  return { isSummarizing: false, endMeeting: unavailable, summarizeMeeting: unavailable, available: false };
}
