export interface Message {
  id: string; text: string; image_url?: string; sender_id: string; sender_name: string; created_at: unknown;
}
export interface Meeting {
  id: string; title: string; minutes: string | null; calendar_event_id: string | null;
  status: 'SCHEDULED' | 'IN_PROGRESS' | 'FINALIZED'; created_at: string; row_version: number;
}
