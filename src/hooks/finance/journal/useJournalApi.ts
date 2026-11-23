import { useState, useRef } from 'react';
import { useLanguage } from "@/contexts/LanguageContext";
import { reportError } from '@/lib/logger';
import { toKstDateString } from '@/lib/kst';
import { toast } from 'sonner';

interface UseJournalApiProps {
  company_code?: string;
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
}

export function useJournalApi({ company_code, apiFetch }: UseJournalApiProps) {
  const { t } = useLanguage();
  const [apiEntries, setApiEntries] = useState<any[]>([]);
  const [isLoadingApi, setIsLoadingApi] = useState(true);
  const uploadIdemRef = useRef<{ sig: string; key: string } | null>(null);
  const reverseIdemRef = useRef<{ sig: string; key: string } | null>(null);

  // PGR147: 확정·역분개는 서버의 현재 row_version 을 읽어 보낸다('1' 고정이면 수정된 전표는 409 STALE_VERSION).
  const readRowVersion = async (id: string): Promise<string> => {
    const res = await apiFetch(`/api/v2/journal-entries/${encodeURIComponent(id)}`);
    if (!res.ok) throw new Error(t('전표를 불러오지 못했습니다.'));
    const data = await res.json();
    return String(data.row_version);
  };

  const loadEntries = async () => {
    if (!company_code) return;
    setIsLoadingApi(true);
    try {
      const res = await apiFetch('/api/v2/journal-entries');
      if (!res.ok) throw new Error('Failed to load journal entries');
      const data = await res.json();
      setApiEntries(data.items || data.entries || []);
    } catch (error) {
      console.error(error);
    } finally {
      setIsLoadingApi(false);
    }
  };

  const uploadJournalEntries = async (validEntries: any[], _originOrOptions?: string | { origin?: string }) => {
    toast.loading(t("데이터를 업로드하는 중입니다..."), { id: "finance-upload" });
    try {
      const payload = Array.isArray(validEntries) && validEntries.length === 1 && validEntries[0]?.header
        ? validEntries[0]
        : validEntries;

      const method = 'POST';
      const path = '/api/v2/journal-entries';
      const body = JSON.stringify(payload);
      const sig = JSON.stringify([method, path, body]);
      if (!uploadIdemRef.current || uploadIdemRef.current.sig !== sig) {
        uploadIdemRef.current = { sig, key: crypto.randomUUID() };
      }

      const res = await apiFetch(path, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': uploadIdemRef.current.key,
        },
        body,
      });
      const result = await res.json().catch(() => ({}));
      toast.dismiss("finance-upload");
      if (res.ok) {
        uploadIdemRef.current = null;
        const count = Array.isArray(validEntries) ? validEntries.length : 1;
        toast.success(t('총 {count}건의 전표가 업로드되었습니다.').replace('{count}', String(count)));
        await loadEntries();
        return true;
      } else {
        toast.error(result.error?.message || result.error || t("업로드 실패"));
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
      const isConfirm = newStatus === 'POSTED';
      const endpoint = isConfirm
        ? `/api/v2/journal-entries/${encodeURIComponent(id)}/confirm`
        : `/api/v2/journal-entries/${encodeURIComponent(id)}/status`;

      const body = isConfirm ? { row_version: await readRowVersion(id) } : { id, status: newStatus, reason };

      const res = await apiFetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showApiErr(res.status, data, t('차변과 대변 합계가 일치하지 않아 확정할 수 없습니다.'), t('상태 변경에 실패했습니다.'));
        return false;
      }
      toast.success(newStatus === 'POSTED' ? t('전표가 확정되었습니다.') : newStatus === 'REJECTED' ? t('전표가 반려되었습니다.') : t('상태가 변경되었습니다.'));
      return true;
    } catch (err: any) {
      console.error(err);
      reportError(err, { action: 'journal_status_change', severity: 'ERROR' });
      toast.error(err.message || t('상태 변경에 실패했습니다.'));
      return false;
    }
  };

  const showApiErr = (status: number, data: any, conflictMsg: string, fallback: string) => {
    const msg = data.error?.message || data.error;
    if (status === 409) toast.error(msg || conflictMsg);
    else if (status === 403) toast.error(msg || t('재무/회계 수정 권한이 없습니다.'));
    else if (status === 400) toast.error(msg || t('잘못된 요청입니다.'));
    else toast.error(msg || fallback);
  };

  const updateJournalEntry = async (
    id: string,
    input: { header: { posting_date: string; description: string }; lines: any[] }
  ): Promise<boolean> => {
    try {
      const rowVersion = await readRowVersion(id);
      const res = await apiFetch(`/api/v2/journal-entries/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({ row_version: rowVersion, ...input }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showApiErr(res.status, data, t('전표 수정에 실패했습니다.'), t('전표 수정에 실패했습니다.'));
        return false;
      }
      toast.success(t('전표가 수정되었습니다.'));
      return true;
    } catch (err: unknown) {
      console.error(err);
      reportError(err, { action: 'journal_update', severity: 'ERROR' });
      toast.error(err instanceof Error ? err.message : t('전표 수정에 실패했습니다.'));
      return false;
    }
  };

  const handleReverse = async (entryId: string, reason: string): Promise<boolean> => {
    try {
      const method = 'POST';
      const path = `/api/v2/journal-entries/${encodeURIComponent(entryId)}/reverse`;
      const rowVersion = await readRowVersion(entryId);
      const body = JSON.stringify({ row_version: rowVersion, posting_date: toKstDateString(), reason: (reason || '역분개').trim() });
      const sig = JSON.stringify([method, path, body]);
      if (!reverseIdemRef.current || reverseIdemRef.current.sig !== sig) reverseIdemRef.current = { sig, key: crypto.randomUUID() };
      const res = await apiFetch(path, { method, headers: { 'Content-Type': 'application/json', 'Idempotency-Key': reverseIdemRef.current.key }, body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { showApiErr(res.status, data, t('역분개할 수 없는 상태입니다.'), t('역분개 처리에 실패했습니다.')); return false; }
      reverseIdemRef.current = null;
      toast.success(t('전표가 역분개되었습니다.'));
      return true;
    } catch (err: unknown) {
      console.error(err);
      reportError(err, { action: 'journal_reverse', severity: 'ERROR' });
      toast.error(err instanceof Error ? err.message : t('역분개 처리에 실패했습니다.'));
      return false;
    }
  };

  return { apiEntries, setApiEntries, isLoadingApi, loadEntries, uploadJournalEntries, handleStatusChange, updateJournalEntry, handleReverse };
}
