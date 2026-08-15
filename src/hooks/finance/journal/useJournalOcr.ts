import { useState } from 'react';
import { useLanguage } from "@/contexts/LanguageContext";
import { useCoinConfirm } from '@/contexts/CoinConfirmContext';
import { reportError } from '@/lib/logger';
import toast from 'react-hot-toast';
import { compressImage } from './compressImage';

interface UseJournalOcrProps {
  company_code?: string;
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
}

export function useJournalOcr({ company_code, apiFetch }: UseJournalOcrProps) {
  const { t } = useLanguage();
  const { requestPayment } = useCoinConfirm();
  const [isUploading, setIsUploading] = useState(false);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputElement = e.target;
    const file = inputElement.files?.[0];
    if (!file || !company_code) return;
    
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
      formData.append('companyCode', company_code);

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

  const runOcrScan = async (file: File) => {
    if (!company_code) throw new Error('Company code missing');
    const formData = new FormData();
    formData.append('file', file);
    formData.append('companyCode', company_code);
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
    isUploading,
    handleFileUpload,
    runOcrScan
  };
}
