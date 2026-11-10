'use client';

import { useRef, useState } from 'react';
import { useV2List } from '@/hooks/v2/useV2List';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { useCollaborationV2 } from '@/components/collaboration/CollaborationV2Provider';

export interface InboxRow {
  id: string; recipient_member_id: string; title: string; body: string; notification_type: string;
  priority: string; is_read: boolean; occurred_at: string; row_version: number;
}
export function useNotificationInbox() {
  const scope = useCollaborationV2();
  const list = useV2List<InboxRow>('notification-inboxes',
    { limit: 200, filters: { recipient_member_id: scope.memberId } }, { ...scope.context, enabled: scope.ready });
  const write = useV2Mutation('notification-inboxes', scope.context);
  const realtimeError = useV2Realtime(scope.ready ? scope.context.companyId : null, ['notification_inbox'], list.refetch);
  const [actionError, setActionError] = useState(false);
  const readKeysRef = useRef(new Map<string, string>());
  const cancelKeysRef = useRef(new Map<string, string>());

  const getReadKey = (id: string) => {
    let key = readKeysRef.current.get(id);
    if (!key) { key = crypto.randomUUID(); readKeysRef.current.set(id, key); }
    return key;
  };
  const getCancelKey = (id: string) => {
    let key = cancelKeysRef.current.get(id);
    if (!key) { key = crypto.randomUUID(); cancelKeysRef.current.set(id, key); }
    return key;
  };

  // 서버 필터와 별도로 다른 수신자의 행을 화면에 싣지 않는다.
  const notifications = [...(list.data ?? [])]
    .filter(row => row.recipient_member_id === scope.memberId)
    .sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at));
  const markRead = async (row: InboxRow) => {
    if (!scope.ready || row.recipient_member_id !== scope.memberId || row.is_read) return;
    const key = getReadKey(row.id);
    await write.mutate(
      { is_read: true, read_at: new Date().toISOString(), row_version: row.row_version },
      { id: row.id, method: 'PATCH', headers: { 'Idempotency-Key': key } }
    );
    readKeysRef.current.delete(row.id);
  };
  const readOne = async (id: string) => {
    if (write.loading) return;
    const row = notifications.find(item => item.id === id);
    if (!row) return;
    setActionError(false);
    try { await markRead(row); } catch { setActionError(true); }
    await list.refetch();
  };
  const readAll = async (): Promise<boolean> => {
    if (!scope.ready || write.loading) return false;
    setActionError(false);
    const unread = notifications.filter(row => !row.is_read);
    if (unread.length === 0) return true;
    const results = await Promise.allSettled(unread.map(markRead));
    const hasFail = results.some(result => result.status === 'rejected');
    if (hasFail) {
      setActionError(true);
      await list.refetch();
      return false;
    }
    await list.refetch();
    return true;
  };
  const dismiss = async (id: string) => {
    if (!scope.ready || write.loading || !notifications.some(row => row.id === id)) return;
    setActionError(false);
    const key = getCancelKey(id);
    try {
      await write.mutate(
        { reason: '사용자 알림 취소' },
        { id, action: 'cancel', headers: { 'Idempotency-Key': key } }
      );
      cancelKeysRef.current.delete(id);
    } catch { setActionError(true); }
    await list.refetch();
  };
  return {
    notifications, loading: scope.loading || list.loading, saving: write.loading, readOne, readAll, dismiss,
    error: scope.error || list.error || realtimeError, actionError, refetch: list.refetch,
  };
}
