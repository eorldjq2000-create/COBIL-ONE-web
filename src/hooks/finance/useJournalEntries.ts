import { useState, useEffect } from 'react';
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from '@/contexts/AuthContext';
import { db, auth } from '@/lib/firebase';
import { collection, query, orderBy, onSnapshot, doc, updateDoc } from 'firebase/firestore';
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
  const { requestPayment } = useCoinConfirm();
  
  const [entries, setEntries] = useState<any[]>([]);
  const [isUploading, setIsUploading] = useState(false);

  useEffect(() => {
    if (!appUser?.company_code) return;
    
    const q = query(
      collection(db, 'Companies', appUser.company_code, 'JournalEntries'),
      orderBy('created_at', 'desc')
    );
    
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setEntries(data);
    });
    
    return () => unsubscribe();
  }, [appUser]);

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
      const token = await auth.currentUser?.getIdToken();
      
      const formData = new FormData();
      formData.append('file', compressedBlob, file.name.replace(/\.[^/.]+$/, "") + ".jpg");
      formData.append('companyCode', appUser.company_code);

      const idempotencyKey = crypto.randomUUID();

      const res = await fetch('/api/finance/journal/ocr', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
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
      const token = await auth.currentUser?.getIdToken();
      const idempotencyKey = crypto.randomUUID();
      const res = await fetch('/api/finance/journal/status', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          companyCode: appUser.company_code,
          id,
          status: newStatus,
          idempotencyKey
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

  return {
    entries,
    isUploading,
    handleFileUpload,
    handleStatusChange,
    appUser
  };
};
