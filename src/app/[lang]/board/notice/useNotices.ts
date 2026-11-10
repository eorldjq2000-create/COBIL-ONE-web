'use client';

import { useState } from 'react';
import { useV2List } from '@/hooks/v2/useV2List';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { useCollaborationV2 } from '@/components/collaboration/CollaborationV2Provider';
import type { Notice } from './types';

export function useNotices(_company_code?: string) {
  const scope = useCollaborationV2();
  const list = useV2List<Notice>('board-posts', { limit: 200 }, { ...scope.context, enabled: scope.ready });
  const employees = useV2List<{ member_id: string | null; name: string }>('employees', { limit: 200 }, { ...scope.context, enabled: scope.ready });
  const write = useV2Mutation('board-posts', scope.context);
  const realtimeError = useV2Realtime(scope.ready ? scope.context.companyId : null, ['board_post'], list.refetch);
  const [actionError, setActionError] = useState(false);
  const notices = [...(list.data ?? [])].sort((a, b) => Number(b.is_pinned) - Number(a.is_pinned) || b.created_at.localeCompare(a.created_at));
  const updateFlags = async (id: string, patch: { is_pinned?: boolean; is_global?: boolean }) => {
    const row = notices.find(item => item.id === id);
    if (!scope.ready || !row || !['DRAFT', 'PUBLISHED'].includes(row.status) || write.loading) return;
    setActionError(false);
    try { await write.mutate({ ...patch, row_version: row.row_version }, { id, method: 'PATCH' }); await list.refetch(); }
    catch { setActionError(true); }
  };
  const handleDelete = async (id: string, event: React.MouseEvent) => {
    event.stopPropagation();
    if (!scope.ready || write.loading || !confirm('이 공지를 취소하시겠습니까?')) return;
    setActionError(false);
    try { await write.mutate({ reason: '사용자 공지 취소' }, { id, action: 'cancel' }); await list.refetch(); }
    catch { setActionError(true); }
  };
  const handleTogglePin = async (id: string, currentPin: boolean, event: React.MouseEvent) => {
    event.stopPropagation(); await updateFlags(id, { is_pinned: !currentPin });
  };
  const publish = async (row: Notice) => {
    if (!scope.ready || row.status !== 'DRAFT' || write.loading) return;
    setActionError(false);
    try { await write.mutate({ from: 'DRAFT', to: 'PUBLISHED' }, { id: row.id, action: 'transition' }); await list.refetch(); }
    catch { setActionError(true); }
  };
  const users = Object.fromEntries(
    (employees.data ?? [])
      .filter((e): e is { member_id: string; name: string } => Boolean(e.member_id))
      .map(e => [e.member_id, { name: e.name }])
  );
  return {
    notices, users, loading: list.loading, saving: write.loading, error: scope.error || list.error || employees.error || realtimeError,
    actionError, handleDelete, handleTogglePin, updateFlags, publish, refetch: list.refetch,
  };
}
