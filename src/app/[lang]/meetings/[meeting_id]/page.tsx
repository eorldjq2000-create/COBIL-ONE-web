'use client';

import { use } from 'react';
import CollaborationV2Provider from '@/components/collaboration/CollaborationV2Provider';
import MeetingRoomContent from './MeetingRoomContent';

export default function MeetingRoomPage({ params }: { params: Promise<{ lang: string; meeting_id: string }> }) {
  const { meeting_id } = use(params);
  return <CollaborationV2Provider><MeetingRoomContent meetingId={meeting_id} /></CollaborationV2Provider>;
}
