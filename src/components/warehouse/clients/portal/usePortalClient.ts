'use client';

import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';
import type { PortalUserListResult } from './portalRequests';

export interface PortalLinkResultData {
  link: string; code: string; expiresAt: number; mailSubject: string; mailBody: string; email: string;
}
export function usePortalClient(_clientId: string) {
  const { t } = useLanguage();
  const pending = async (..._args: unknown[]): Promise<boolean> => {
    toast.info(t('포털 초대 링크·담당자 계정·원장 설정은 준비 중입니다.'));
    return false;
  };
  return {
    data: null as PortalUserListResult | null, status: 'error' as const, errorCode: 'PREPARING', busy: false,
    linkResult: null as PortalLinkResultData | null, reload: pending, invite: pending, resend: pending,
    revoke: pending, resetLink: pending, disable: pending, setShowLedger: pending, clearLinkResult: () => {},
  };
}
