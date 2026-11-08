'use client';

import { useCallback } from 'react';
import type { Meeting } from './types';

interface UseMeetingMessagesProps {
  meetingId: string; meeting: Meeting | null; company_code?: string; userUid?: string; userName?: string;
}
export function useMeetingMessages(_props: UseMeetingMessagesProps) {
  const sendMessage = useCallback(async (_text: string) => false, []);
  const uploadImage = useCallback(async (_file: File) => false, []);
  return { isSending: false, sendMessage, uploadImage, available: false };
}
