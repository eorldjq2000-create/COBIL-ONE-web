import { useState, useCallback } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { useApiClient } from '@/lib/apiClient';
import { generateErrorCsv, triggerCsvDownload } from './salesOrderImport.logic';

export interface RowErrorItem {
  row: number;
  key?: string;
  code: string;
  message?: string;
}

export interface OrderPreviewItem {
  key: string;
  clientName: string;
  deliveryDate: string;
  itemCount: number;
  total: number;
}

export interface PreviewData {
  orders: OrderPreviewItem[];
  errors: RowErrorItem[];
  okCount: number;
  errorCount: number;
}

export interface CommitResultData {
  committed: number;
  failed: Array<{ key: string; code: string }>;
  orderIds: string[];
}

export function useSalesOrderImport() {
  const { t } = useLanguage();
  const apiFetch = useApiClient();

  const [file, setFile] = useState<File | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>('');
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [errors, setErrors] = useState<RowErrorItem[]>([]);
  const [commitResult, setCommitResult] = useState<CommitResultData | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const handleFileSelect = useCallback((selectedFile: File | null) => {
    setFile(selectedFile);
    setPreview(null);
    setErrors([]);
    setCommitResult(null);
    if (selectedFile) {
      setIdempotencyKey(crypto.randomUUID());
    } else {
      setIdempotencyKey('');
    }
  }, []);

  const runPreview = useCallback(async () => {
    if (!file) {
      toast.error(t('가져올 엑셀 파일을 선택하세요.'));
      return;
    }
    const fd = new FormData();
    fd.append('file', file);
    fd.append('mode', 'preview');

    setIsSubmitting(true);
    try {
      const res = await apiFetch('/api/trade/sales-orders/import', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || t('수주 등록에 실패했습니다.'));
        return;
      }
      setPreview(data);
      setErrors(data.errors || []);
      setCommitResult(null);
    } catch (err) {
      console.error(err);
      toast.error(t('수주 등록에 실패했습니다.'));
    } finally {
      setIsSubmitting(false);
    }
  }, [file, apiFetch, t]);

  const runCommit = useCallback(
    async (onSuccess?: () => void) => {
      if (!file || !idempotencyKey) return;
      const fd = new FormData();
      fd.append('file', file);
      fd.append('mode', 'commit');

      setIsSubmitting(true);
      try {
        const res = await apiFetch('/api/trade/sales-orders/import', {
          method: 'POST',
          headers: {
            'Idempotency-Key': idempotencyKey,
          },
          body: fd,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          toast.error(data.error || t('수주 등록에 실패했습니다.'));
          if (data.errors) {
            setErrors(data.errors);
          }
          return;
        }
        setCommitResult(data);
        if (data.failed && data.failed.length > 0) {
          toast.warning(t('수주 등록에 실패했습니다.'));
        } else {
          toast.success(t('등록 완료'));
        }
        if (onSuccess) {
          onSuccess();
        }
      } catch (err) {
        console.error(err);
        toast.error(t('수주 등록에 실패했습니다.'));
      } finally {
        setIsSubmitting(false);
      }
    },
    [file, idempotencyKey, apiFetch, t]
  );

  const downloadErrors = useCallback(() => {
    if (errors.length === 0) return;
    const csv = generateErrorCsv(errors, t);
    triggerCsvDownload(csv, `sales_order_import_errors_${Date.now()}.csv`);
  }, [errors, t]);

  const reset = useCallback(() => {
    setFile(null);
    setIdempotencyKey('');
    setPreview(null);
    setErrors([]);
    setCommitResult(null);
    setIsSubmitting(false);
  }, []);

  return {
    file,
    idempotencyKey,
    preview,
    errors,
    commitResult,
    isSubmitting,
    handleFileSelect,
    runPreview,
    runCommit,
    downloadErrors,
    reset,
  };
}
