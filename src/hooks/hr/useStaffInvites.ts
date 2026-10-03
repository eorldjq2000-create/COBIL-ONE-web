import { useState, useCallback } from 'react';
import { apiFetch } from '@/lib/apiClient';
import { useLanguage } from '@/contexts/LanguageContext';
import { InviteSeatStatus, InviteRowResult, InviteResultItem } from '@/lib/hr/staffInvites/inviteExcel';

export interface StaffInvitePreviewResponse {
  mode: 'preview';
  total: number;
  valid: number;
  invalid: number;
  seat: InviteSeatStatus;
  ignoredColumns: string[];
  rows: InviteRowResult[];
}

export interface StaffInviteCommitItem extends InviteResultItem {
  inviteId: string;
  row: number;
  name: string;
  code: string;
  link: string;
  rank?: string;
  department?: string | null;
  expires_at?: string;
}

export interface StaffInviteCommitResponse {
  mode: 'commit';
  created: number;
  expires_at: string;
  items: StaffInviteCommitItem[];
}

export interface StaffInviteListItem {
  inviteId: string;
  name: string;
  rank: string;
  department: string | null;
  join_date: string | null;
  employee_id: string | null;
  branch: string | null;
  status: 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'CANCELED';
  expires_at: string | null;
  created_at: string | null;
  accepted_at: string | null;
}

export interface StaffInviteReissueResponse {
  inviteId: string;
  code: string;
  link: string;
  expires_at: string;
}

export function parseStaffInviteError(
  code: string | undefined,
  defaultMsg: string | undefined,
  t: (key: string) => string
): string {
  switch (code) {
    case 'FILE_INVALID': return t('올바른 엑셀 파일(.xlsx, .xls)을 업로드해 주세요.');
    case 'NO_ROWS': return t('등록할 데이터가 없습니다.');
    case 'TOO_MANY_ROWS': return t('한 번에 최대 400명까지 등록할 수 있습니다.');
    case 'ROWS_INVALID':
    case 'ROW_ERRORS': return t('오류가 있는 행이 포함되어 있습니다. 내용을 수정한 후 다시 시도해 주세요.');
    case 'SEAT_LIMIT': return t('정원이 부족합니다. 요금제 업그레이드가 필요합니다.');
    case 'DUPLICATE_EMPLOYEE_ID': return t('이미 등록되었거나 초대 대기 중인 사번이 있습니다.');
    case 'INVITE_NOT_REISSUABLE': return t('재발급할 수 없는 상태입니다.');
    case 'INVITE_ALREADY_ACCEPTED': return t('이미 가입 완료된 초대는 취소할 수 없습니다.');
    case 'FORBIDDEN': return t('HR 관리 권한이 없습니다 (master/admin 전용).');
    default: return defaultMsg || t('요청 처리 중 오류가 발생했습니다.');
  }
}

export function useStaffInvites() {
  const { t } = useLanguage();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const request = useCallback(
    async <T>(url: string, init: RequestInit): Promise<T> => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiFetch(url, init);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const msg = parseStaffInviteError(data.code, data.error, t);
          setError(msg);
          throw new Error(msg);
        }
        return data as T;
      } finally {
        setLoading(false);
      }
    },
    [t]
  );

  const sendImport = useCallback(
    async <T>(file: File, mode: 'preview' | 'commit', moduleAccess?: string[]): Promise<T> => {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('mode', mode);
      if (moduleAccess && moduleAccess.length > 0) {
        formData.append('module_access', JSON.stringify(moduleAccess));
      }
      return request<T>('/api/hr/staff-invites/import', { method: 'POST', body: formData });
    },
    [request]
  );

  const preview = useCallback(
    (file: File, moduleAccess?: string[]) =>
      sendImport<StaffInvitePreviewResponse>(file, 'preview', moduleAccess),
    [sendImport]
  );

  const commit = useCallback(
    (file: File, moduleAccess?: string[]) =>
      sendImport<StaffInviteCommitResponse>(file, 'commit', moduleAccess),
    [sendImport]
  );

  const list = useCallback(
    async (status?: string): Promise<StaffInviteListItem[]> => {
      const qs = status ? `?status=${encodeURIComponent(status)}` : '';
      const data = await request<{ items?: StaffInviteListItem[] }>(`/api/hr/staff-invites${qs}`, { method: 'GET' });
      return data.items || [];
    },
    [request]
  );

  const reissue = useCallback(
    (id: string) =>
      request<StaffInviteReissueResponse>(`/api/hr/staff-invites/${encodeURIComponent(id)}/reissue`, { method: 'POST' }),
    [request]
  );

  const cancel = useCallback(
    async (id: string): Promise<boolean> => {
      await request<{ success: boolean }>(`/api/hr/staff-invites/${encodeURIComponent(id)}/cancel`, { method: 'POST' });
      return true;
    },
    [request]
  );

  return { loading, error, setError, preview, commit, list, reissue, cancel };
}
