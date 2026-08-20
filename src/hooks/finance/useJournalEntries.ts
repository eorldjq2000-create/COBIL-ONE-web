import { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useApiClient } from '@/lib/apiClient';
import { db } from '@/lib/firebase';
import { collection, query, orderBy, onSnapshot, limit, startAfter } from 'firebase/firestore';
import { useJournalOcr } from './journal/useJournalOcr';
import { useJournalApi } from './journal/useJournalApi';

export const useJournalEntries = () => {
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  
  const [entries, setEntries] = useState<any[]>([]);
  const [lastVisible, setLastVisible] = useState<any>(null);
  const [hasMore, setHasMore] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const { isUploading, handleFileUpload, runOcrScan } = useJournalOcr({
    company_code: appUser?.company_code ?? undefined,
    apiFetch
  });

  const {
    apiEntries,
    setApiEntries,
    isLoadingApi,
    loadEntries,
    uploadJournalEntries,
    handleStatusChange
  } = useJournalApi({
    company_code: appUser?.company_code ?? undefined,
    apiFetch
  });

  // 🚀 [Phase 6] 100건 제한 룰에 맞춘 limit(50) 쿼리 및 최초 구독
  useEffect(() => {
    if (!appUser?.company_code) return;
    
    const q = query(
      collection(db, 'Companies', appUser.company_code, 'JournalEntries'),
      orderBy('created_at', 'desc'),
      limit(50)
    );
    
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() }));
      setEntries(data);
      if (snapshot.docs.length > 0) {
        setLastVisible(snapshot.docs[snapshot.docs.length - 1]);
      }
      setHasMore(snapshot.docs.length === 50);
    });
    
    return () => unsubscribe();
  }, [appUser]);

  // 🚀 [Phase 6] 무한 스크롤 / Load More 커서 페이지네이션
  const loadMore = async () => {
    if (!appUser?.company_code || !lastVisible || !hasMore || isLoadingMore) return;
    
    setIsLoadingMore(true);
    try {
      const { getDocs } = await import('firebase/firestore');
      const nextQ = query(
        collection(db, 'Companies', appUser.company_code, 'JournalEntries'),
        orderBy('created_at', 'desc'),
        startAfter(lastVisible),
        limit(50)
      );
      
      const snapshot = await getDocs(nextQ);
      const data = snapshot.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() }));
      
      setEntries(prev => {
        const newEntries = [...prev];
        data.forEach(item => {
          if (!newEntries.some(e => e.id === item.id)) {
            newEntries.push(item);
          }
        });
        return newEntries;
      });
      
      if (snapshot.docs.length > 0) {
        setLastVisible(snapshot.docs[snapshot.docs.length - 1]);
      }
      setHasMore(snapshot.docs.length === 50);
    } catch (err) {
      console.error("Load more failed", err);
    } finally {
      setIsLoadingMore(false);
    }
  };

  return {
    entries,
    apiEntries,
    setApiEntries,
    isLoadingApi,
    loadEntries,
    uploadJournalEntries,
    runOcrScan,
    isUploading,
    hasMore,
    isLoadingMore,
    loadMore,
    handleFileUpload,
    handleStatusChange,
    appUser
  };
};
