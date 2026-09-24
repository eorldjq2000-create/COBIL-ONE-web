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

  const uploadJournalEntries = async (validEntries: any[]) => {
    toast.loading("데이터를 업로드하는 중입니다...", { id: "finance-upload" });
    try {
      const res = await apiFetch('/api/finance/journal-entries', {
        method: 'POST',
        headers: {
          'Idempotency-Key': crypto.randomUUID(),
        },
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

  const handleStatusChange = async (id: string, newStatus: string) => {
    if (!company_code) return;
    try {
      const idempotencyKey = crypto.randomUUID();
      const res = await apiFetch('/api/finance/journal/status', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey
        },
        body: JSON.stringify({
          company_code,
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

  return {
    apiEntries,
    setApiEntries,
    isLoadingApi,
    loadEntries,
    uploadJournalEntries,
    handleStatusChange
  };
}
