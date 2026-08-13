import { useState, useEffect } from 'react';
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from '@/contexts/AuthContext';
import { useApiClient } from '@/lib/apiClient';
import { db } from '@/lib/firebase';
import { collection, query, orderBy, onSnapshot, doc, limit, startAfter } from 'firebase/firestore';
import toast from 'react-hot-toast';
import { reportError } from '@/lib/logger';
import { useCoinConfirm } from '@/contexts/CoinConfirmContext';

const compressImage = (file: File): Promise<Blob> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

        if (width > 1200) {
          height = Math.round((height * 1200) / width);
          width = 1200;
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Failed to get canvas context'));
        
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Canvas toBlob failed'));
        }, 'image/jpeg', 0.8);
      };
      img.onerror = () => reject(new Error('Image load failed'));
      if (event.target?.result) {
        img.src = event.target.result as string;
      }
    };
    reader.onerror = () => reject(new Error('File read failed'));
    reader.readAsDataURL(file);
  });
};

export const useJournalEntries = () => {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const { requestPayment } = useCoinConfirm();
  
  const [entries, setEntries] = useState<any[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [lastVisible, setLastVisible] = useState<any>(null);
  const [hasMore, setHasMore] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  // 🚀 [Phase 6] 100건 제한 룰에 맞춘 limit(50) 쿼리 및 최초 구독
  useEffect(() => {
    if (!appUser?.company_code) return;
    
    const q = query(
      collection(db, 'Companies', appUser.company_code, 'JournalEntries'),
      orderBy('created_at', 'desc'),
      limit(50)
    );
    
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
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
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      
      setEntries(prev => {
        // 기존 데이터와 병합하되 중복 제거 (방어 코드)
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

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputElement = e.target;
    const file = inputElement.files?.[0];
    if (!file || !appUser?.company_code) return;
    
    const isConfirmed = await requestPayment(10, '영수증 AI 스캔 및 분석');
    if (!isConfirmed) {
      inputElement.value = '';
      return;
    }
    
    setIsUploading(true);
    const loadingToast = toast.loading(t('서버 AI 분석 중...'));
    try {
      // 1. 압축
      const compressedBlob = await compressImage(file);
      
      // 2. 백엔드 API 연동
      const formData = new FormData();
      formData.append('file', compressedBlob, file.name.replace(/\.[^/.]+$/, "") + ".jpg");
      formData.append('companyCode', appUser.company_code);

      const idempotencyKey = crypto.randomUUID();

      const res = await apiFetch('/api/finance/journal/ocr', {
        method: 'POST',
        headers: {
          'Idempotency-Key': idempotencyKey
        },
        body: formData
      });

      if (!res.ok) {
        if (res.status === 402) {
          throw new Error('AI 코인이 부족합니다. 충전 후 이용해주세요.');
        } else if (res.status === 409) {
          throw new Error('이미 등록 처리 중인 영수증입니다.');
        }
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || 'API Error');
      }
      
      toast.success(t('영수증 스캔 및 전표 등록 완료!'), { id: loadingToast });
    } catch (err: any) {
      console.error(err);
      reportError(err, { action: 'journal_receipt_scan', severity: 'WARN' });
      toast.error(err.message || t('영수증 처리 중 오류가 발생했습니다.'), { id: loadingToast });
    } finally {
      setIsUploading(false);
      inputElement.value = '';
    }
  };

  const handleStatusChange = async (id: string, newStatus: string) => {
    if (!appUser?.company_code) return;
    try {
      const idempotencyKey = crypto.randomUUID();
      const res = await apiFetch('/api/finance/journal/status', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey
        },
        body: JSON.stringify({
          company_code: appUser.company_code,
          id,
          status: newStatus
        })
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'API Error');
      }
    } catch (err) {
      console.error(err);
      reportError(err, { action: 'journal_status_change', severity: 'ERROR' });
      toast.error(t('상태 변경에 실패했습니다.'));
    }
  };

  const [apiEntries, setApiEntries] = useState<any[]>([]);
  const [isLoadingApi, setIsLoadingApi] = useState(true);

  const loadEntries = async () => {
    if (!appUser?.company_code) return;
    setIsLoadingApi(true);
    try {
      const res = await apiFetch('/api/finance/journal-entries');
      if (!res.ok) throw new Error('Failed to load journal entries');
      const data = await res.json();
      setApiEntries(data.entries || []);
    } catch (error) {
      console.error(error);
    } finally {
      setIsLoadingApi(false);
    }
  };

  const uploadJournalEntries = async (validEntries: any[]) => {
    toast.loading("데이터를 업로드하는 중입니다...", { id: "finance-upload" });
    try {
      const res = await apiFetch('/api/finance/journal-entries', {
        method: 'POST',
        body: JSON.stringify(validEntries)
      });
      const result = await res.json();
      toast.dismiss("finance-upload");
      if (result.success) {
        toast.success(`총 ${validEntries.length}건의 전표가 업로드되었습니다.`);
        await loadEntries();
        return true;
      } else {
        toast.error(result.error || "업로드 실패");
        return false;
      }
    } catch (e: any) {
      toast.dismiss("finance-upload");
      toast.error(e.message || "업로드 실패");
      return false;
    }
  };

  const runOcrScan = async (file: File) => {
    if (!appUser?.company_code) throw new Error('Company code missing');
    const formData = new FormData();
    formData.append('file', file);
    formData.append('companyCode', appUser.company_code);
    const res = await apiFetch('/api/finance/journal/ocr', {
      method: 'POST',
      headers: {
        'Idempotency-Key': crypto.randomUUID()
      },
      body: formData
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'OCR failed');
    return data;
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
