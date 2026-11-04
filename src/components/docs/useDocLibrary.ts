'use client';

import { useCallback, useEffect, useState } from 'react';
import { DocFolder, DocumentItem, DocUsageSummary } from '@/lib/docs/docTypes';
import { ActiveModal } from './docUiTypes';

export function useDocLibrary() {
  const [folders, setFolders] = useState<DocFolder[]>([]);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ACTIVE' | 'ARCHIVED' | 'DELETED'>('ACTIVE');
  const [usage, setUsage] = useState<DocUsageSummary | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isFeatureOff, setIsFeatureOff] = useState(false);
  const [isStorageMissing, setIsStorageMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeModal, setActiveModal] = useState<ActiveModal>(null);

  const fetchFolders = useCallback(async () => {
    try {
      const res = await fetch('/api/docs/folders');
      if (res.status === 403) {
        const body = await res.json().catch(() => ({}));
        if (body.error === 'FEATURE_OFF') {
          setIsFeatureOff(true);
          return;
        }
      }
      if (res.ok) {
        const data = await res.json();
        setFolders(data.items || []);
      }
    } catch {
      setError('폴더 목록을 불러오지 못했습니다.');
    }
  }, []);

  const fetchUsage = useCallback(async () => {
    try {
      const res = await fetch('/api/docs/usage');
      if (res.ok) {
        const data = await res.json();
        setUsage(data);
      }
    } catch {
      // 용량 요약 조회 실패는 조용히 무시
    }
  }, []);

  const fetchDocuments = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (selectedFolderId) params.set('folder', selectedFolderId);
      if (searchQuery.trim().length >= 2) params.set('q', searchQuery.trim());
      params.set('status', statusFilter);

      const res = await fetch(`/api/docs?${params.toString()}`);
      if (res.status === 403) {
        const body = await res.json().catch(() => ({}));
        if (body.error === 'FEATURE_OFF') {
          setIsFeatureOff(true);
          return;
        }
      }
      if (!res.ok) {
        throw new Error('FAILED_TO_FETCH_DOCS');
      }
      const data = await res.json();
      setDocuments(data.items || []);
    } catch {
      setError('문서 목록을 불러오지 못했습니다.');
    } finally {
      setIsLoading(false);
    }
  }, [selectedFolderId, searchQuery, statusFilter]);

  const downloadDoc = useCallback(async (doc: DocumentItem, v?: number) => {
    try {
      const url = v ? `/api/docs/${doc.id}/download?v=${v}` : `/api/docs/${doc.id}/download`;
      const res = await fetch(url);
      if (!res.ok) {
        alert('문서를 내려받을 수 없습니다. 권한을 확인하세요.');
        return;
      }
      const data = await res.json();
      if (data.url) {
        window.open(data.url, '_blank', 'noopener,noreferrer');
      }
    } catch {
      alert('다운로드 중 오류가 발생했습니다.');
    }
  }, []);

  const toggleArchive = useCallback(async (doc: DocumentItem) => {
    const nextStatus = doc.status === 'ARCHIVED' ? 'ACTIVE' : 'ARCHIVED';
    try {
      const res = await fetch(`/api/docs/${doc.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        fetchDocuments();
      }
    } catch {
      alert('상태 변경에 실패했습니다.');
    }
  }, [fetchDocuments]);

  const deleteDoc = useCallback(async (doc: DocumentItem) => {
    if (!confirm(`'${doc.title}' 문서를 삭제하시겠습니까?`)) return;
    try {
      const res = await fetch(`/api/docs/${doc.id}`, { method: 'DELETE' });
      if (res.ok) {
        fetchDocuments();
        fetchUsage();
      } else {
        const body = await res.json().catch(() => ({}));
        if (body.error === 'LEGAL_HOLD') {
          alert('법적 보존(Legal Hold) 설정된 문서는 삭제할 수 없습니다.');
        } else {
          alert('삭제에 실패했습니다.');
        }
      }
    } catch {
      alert('삭제 중 오류가 발생했습니다.');
    }
  }, [fetchDocuments, fetchUsage]);

  useEffect(() => {
    fetchFolders();
    fetchUsage();
  }, [fetchFolders, fetchUsage]);

  useEffect(() => {
    if (!isFeatureOff) {
      fetchDocuments();
    }
  }, [isFeatureOff, fetchDocuments]);

  return {
    folders,
    documents,
    selectedFolderId,
    setSelectedFolderId,
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    usage,
    isLoading,
    isFeatureOff,
    isStorageMissing,
    setIsStorageMissing,
    error,
    activeModal,
    setActiveModal,
    fetchFolders,
    fetchDocuments,
    fetchUsage,
    downloadDoc,
    toggleArchive,
    deleteDoc,
  };
}
