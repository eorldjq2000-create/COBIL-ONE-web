'use client';

import { useState } from 'react';
import { useV2List } from '@/hooks/v2/useV2List';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { useCollaborationV2 } from '@/components/collaboration/CollaborationV2Provider';
import type { FolderRow, DocumentRow, DocModal } from './docV2Types';

export function useDocLibrary() {
  const scope = useCollaborationV2();
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ACTIVE');
  const [activeModal, setActiveModal] = useState<DocModal>(null);
  const [actionError, setActionError] = useState(false);
  const context = { ...scope.context, enabled: scope.ready };
  const folders = useV2List<FolderRow>('doc-folders', { limit: 200 }, context);
  const documents = useV2List<DocumentRow>('doc-documents', { limit: 200, filters: {
    folder_id: selectedFolderId, status: statusFilter,
  } }, context);
  const write = useV2Mutation('doc-documents', scope.context);
  const refresh = async () => { await Promise.all([folders.refetch(), documents.refetch()]); };
  const realtimeError = useV2Realtime(scope.ready ? scope.context.companyId : null, ['doc_folder', 'doc_document'], refresh);
  const toggleArchive = async (doc: DocumentRow) => {
    if (!scope.ready || doc.status !== 'ACTIVE' || write.loading) return;
    setActionError(false);
    try {
      await write.mutate(
        { from: 'ACTIVE', to: 'ARCHIVED' },
        { id: doc.id, action: 'transition', headers: { 'Idempotency-Key': `archive-${doc.id}-${doc.row_version}` } }
      );
      await documents.refetch();
    } catch { setActionError(true); }
  };
  const deleteDoc = async (doc: DocumentRow) => {
    if (!scope.ready || write.loading || !confirm('이 문서를 취소하시겠습니까?')) return;
    setActionError(false);
    try {
      await write.mutate(
        { reason: '사용자 문서 취소' },
        { id: doc.id, action: 'cancel', headers: { 'Idempotency-Key': `cancel-${doc.id}-${doc.row_version}` } }
      );
      await documents.refetch();
    } catch { setActionError(true); }
  };
  return {
    folders: folders.data ?? [],
    documents: (documents.data ?? []).filter(doc => doc.title.toLowerCase().includes(searchQuery.trim().toLowerCase())),
    selectedFolderId, setSelectedFolderId, searchQuery, setSearchQuery, statusFilter, setStatusFilter,
    activeModal, setActiveModal, isLoading: folders.loading || documents.loading, saving: write.loading,
    error: scope.error || folders.error || documents.error || realtimeError, actionError,
    fetchFolders: folders.refetch, fetchDocuments: documents.refetch, refresh,
    toggleArchive, deleteDoc,
  };
}
