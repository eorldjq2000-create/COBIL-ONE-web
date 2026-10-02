import { useState } from 'react';
import { useLanguage } from "@/contexts/LanguageContext";
import { reportError } from '@/lib/logger';
import toast from 'react-hot-toast';

interface UseJournalApiProps {
  company_code?: string;
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
}

export function useJournalApi({ company_code, apiFetch }: UseJournalApiProps) {
  const { t } = useLanguage();
  const [apiEntries, setApiEntries] = useState<any[]>([]);
  const [isLoadingApi, setIsLoadingApi] = useState(true);

  const loadEntries = async () => {
    if (!company_code) return;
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

  const uploadJournalEntries = async (validEntries: any[], originOrOptions?: string | { origin?: string }) => {
    toast.loading(t("데이터를 업로드하는 중입니다..."), { id: "finance-upload" });
    try {
      const origin = typeof originOrOptions === 'string' ? originOrOptions : originOrOptions?.origin;
      const url = origin ? `/api/finance/journal-entries?origin=${encodeURIComponent(origin)}` : '/api/finance/journal-entries';
      const res = await apiFetch(url, {
        method: 'POST',
        headers: {
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify(validEntries)
      });
      const result = await res.json();
      toast.dismiss("finance-upload");
      if (result.success) {
        toast.success(t('총 {count}건의 전표가 업로드되었습니다.').replace('{count}', String(validEntries.length)));
        await loadEntries();
        return true;
      } else {
        toast.error(result.error || t("업로드 실패"));
        return false;
      }
    } catch (e: any) {
      toast.dismiss("finance-upload");
      toast.error(e.message || t("업로드 실패"));
      return false;
    }
  };

  const handleStatusChange = async (
    id: string,
    newStatus: 'POSTED' | 'REJECTED' | string,
    reason?: string
  ): Promise<boolean> => {
    try {
      const res = await apiFetch('/api/finance/journal/status', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id,
          status: newStatus,
          reason,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409) {
          toast.error(data.error || t('차변과 대변 합계가 일치하지 않아 확정할 수 없습니다.'));
        } else if (res.status === 400) {
          toast.error(data.error || t('잘못된 요청입니다.'));
        } else {
          toast.error(data.error || t('상태 변경에 실패했습니다.'));
        }
        return false;
      }
      if (newStatus === 'POSTED') {
        toast.success(t('전표가 확정되었습니다.'));
      } else if (newStatus === 'REJECTED') {
        toast.success(t('전표가 반려되었습니다.'));
      } else {
        toast.success(t('상태가 변경되었습니다.'));
      }
      return true;
    } catch (err: any) {
      console.error(err);
      reportError(err, { action: 'journal_status_change', severity: 'ERROR' });
      toast.error(err.message || t('상태 변경에 실패했습니다.'));
      return false;
    }
  };

  const handleReverse = async (
    entryId: string,
    reason: string
  ): Promise<boolean> => {
    try {
      const res = await apiFetch('/api/finance/journal/reverse', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          entryId,
          reason,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409) {
          toast.error(data.error || t('역분개할 수 없는 상태입니다.'));
        } else if (res.status === 403) {
          toast.error(data.error || t('재무/회계 수정 권한이 없습니다.'));
        } else if (res.status === 400) {
          toast.error(data.error || t('잘못된 요청입니다.'));
        } else {
          toast.error(data.error || t('역분개 처리에 실패했습니다.'));
        }
        return false;
      }
      toast.success(t('전표가 역분개되었습니다.'));
      return true;
    } catch (err: unknown) {
      console.error(err);
      reportError(err, { action: 'journal_reverse', severity: 'ERROR' });
      const message = err instanceof Error ? err.message : t('역분개 처리에 실패했습니다.');
      toast.error(message);
      return false;
    }
  };

  return {
    apiEntries,
    setApiEntries,
    isLoadingApi,
    loadEntries,
    uploadJournalEntries,
    handleStatusChange,
    handleReverse,
  };
}
