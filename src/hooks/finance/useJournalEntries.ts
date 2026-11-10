import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useApiClient } from '@/lib/apiClient';
import { useJournalOcr } from './journal/useJournalOcr';
import { useJournalApi } from './journal/useJournalApi';

export const useJournalEntries = () => {
  const { appUser } = useAuth();
  const apiFetch = useApiClient();

  const [entries, setEntries] = useState<any[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const { isUploading, handleFileUpload, runOcrScan } = useJournalOcr({
    company_code: appUser?.company_code ?? undefined,
    apiFetch,
  });

  const {
    apiEntries,
    setApiEntries,
    isLoadingApi,
    loadEntries: baseLoadEntries,
    uploadJournalEntries,
    handleStatusChange,
  } = useJournalApi({
    company_code: appUser?.company_code ?? undefined,
    apiFetch,
  });

  // v2 API를 통한 전표 목록 로드
  const loadEntries = useCallback(async () => {
    if (!appUser?.company_code) return;
    try {
      const res = await apiFetch('/api/v2/journal-entries');
      if (res.ok) {
        const data = await res.json();
        const items = data.items || data.entries || [];
        setEntries(items);
        setApiEntries(items);
        setHasMore(items.length >= 50);
      }
    } catch (err) {
      console.error('Failed to load v2 journal entries:', err);
    }
  }, [appUser?.company_code, apiFetch, setApiEntries]);

  // 최초 로드
  useEffect(() => {
    loadEntries();
  }, [loadEntries]);

  // 무한 스크롤 / Load More
  const loadMore = useCallback(async () => {
    if (!appUser?.company_code || !hasMore || isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const lastEntry = entries[entries.length - 1];
      const toDate = lastEntry?.posting_date || lastEntry?.date;
      const url = toDate
        ? `/api/v2/journal-entries?to=${encodeURIComponent(toDate)}`
        : '/api/v2/journal-entries';

      const res = await apiFetch(url);
      if (res.ok) {
        const data = await res.json();
        const items = data.items || data.entries || [];
        setEntries(prev => {
          const existingIds = new Set(prev.map(e => e.id));
          const appended = items.filter((item: any) => !existingIds.has(item.id));
          return [...prev, ...appended];
        });
        setHasMore(items.length >= 50);
      } else {
        setHasMore(false);
      }
    } catch (err) {
      console.error('Load more v2 journal entries failed:', err);
    } finally {
      setIsLoadingMore(false);
    }
  }, [appUser?.company_code, hasMore, isLoadingMore, entries, apiFetch]);

  return {
    entries,
    apiEntries,
    setApiEntries,
    isLoadingApi,
    loadEntries: baseLoadEntries,
    uploadJournalEntries,
    runOcrScan,
    isUploading,
    hasMore,
    isLoadingMore,
    loadMore,
    handleFileUpload,
    handleStatusChange,
    appUser,
  };
};
