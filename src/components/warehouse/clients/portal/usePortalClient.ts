"use client";

import { useState, useEffect, useRef, useCallback } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { useApiClient } from '@/lib/apiClient';
import {
  buildListRequest, buildInviteRequest, buildResendRequest, buildRevokeRequest,
  buildResetLinkRequest, buildDisableRequest, buildSettingsRequest,
  parseErrorCode, parseLinkResult, type PortalUserListResult,
} from './portalRequests';
import { portalErrorText } from './portalModal.logic';

export interface PortalLinkResultData {
  link: string;
  code: string;
  expiresAt: number;
  mailSubject: string;
  mailBody: string;
  email: string;
}

export function usePortalClient(clientId: string) {
  const { t } = useLanguage();
  const apiFetch = useApiClient();

  const [data, setData] = useState<PortalUserListResult | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [linkResult, setLinkResult] = useState<PortalLinkResultData | null>(null);

  const aliveRef = useRef(true);
  const busyRef = useRef(false);
  const dataRef = useRef<PortalUserListResult | null>(null);
  dataRef.current = data;

  const reload = useCallback(async () => {
    setStatus('loading');
    setErrorCode(null);
    try {
      const req = buildListRequest(clientId);
      const res = await apiFetch(req.url, req.init);
      const json = await res.json().catch(() => null);
      if (!aliveRef.current) return;
      if (res.ok && json) {
        setData(json as PortalUserListResult);
        setStatus('ready');
      } else {
        setErrorCode(parseErrorCode(json) || null);
        setStatus('error');
      }
    } catch {
      if (!aliveRef.current) return;
      setStatus('error');
      setErrorCode(null);
    }
  }, [clientId, apiFetch]);

  useEffect(() => {
    aliveRef.current = true;
    void reload();
    return () => { aliveRef.current = false; };
  }, [reload]);

  const clearLinkResult = useCallback(() => { setLinkResult(null); }, []);

  const runMutation = useCallback(
    async (runner: () => Promise<{ ok: boolean; toastSuccess?: () => void; linkData?: PortalLinkResultData }>): Promise<boolean> => {
      if (busyRef.current) return false;
      busyRef.current = true;
      if (aliveRef.current) setBusy(true);
      try {
        const result = await runner();
        if (result.ok) {
          if (result.linkData && aliveRef.current) setLinkResult(result.linkData);
          if (result.toastSuccess) result.toastSuccess();
          await reload();
          return true;
        }
        return false;
      } finally {
        busyRef.current = false;
        if (aliveRef.current) setBusy(false);
      }
    },
    [reload]
  );

  const invite = useCallback(async (email: string, name: string): Promise<boolean> => {
    return runMutation(async () => {
      const req = buildInviteRequest({ clientId, email, name }, crypto.randomUUID());
      const res = await apiFetch(req.url, req.init);
      const json = await res.json().catch(() => null);
      if (res.ok) {
        const parsed = parseLinkResult(json);
        if (parsed.ok) {
          return { ok: true, toastSuccess: () => toast.success(t('초대 링크를 생성했습니다.')), linkData: { ...parsed, email } };
        }
        toast.error(portalErrorText('LINK_NOT_AVAILABLE', t));
        return { ok: false };
      }
      toast.error(portalErrorText(parseErrorCode(json), t));
      return { ok: false };
    });
  }, [clientId, apiFetch, runMutation, t]);

  const resend = useCallback(async (inviteId: string): Promise<boolean> => {
    const email = dataRef.current?.invites.find((i) => i.id === inviteId)?.email ?? '';
    return runMutation(async () => {
      const req = buildResendRequest(inviteId, crypto.randomUUID());
      const res = await apiFetch(req.url, req.init);
      const json = await res.json().catch(() => null);
      if (res.ok) {
        const parsed = parseLinkResult(json);
        if (parsed.ok) {
          return { ok: true, toastSuccess: () => toast.success(t('새 초대 링크를 생성했습니다.')), linkData: { ...parsed, email } };
        }
        toast.error(portalErrorText('LINK_NOT_AVAILABLE', t));
        return { ok: false };
      }
      toast.error(portalErrorText(parseErrorCode(json), t));
      return { ok: false };
    });
  }, [apiFetch, runMutation, t]);

  const resetLink = useCallback(async (uid: string): Promise<boolean> => {
    const email = dataRef.current?.users.find((u) => u.uid === uid)?.email ?? '';
    return runMutation(async () => {
      const req = buildResetLinkRequest(uid, crypto.randomUUID());
      const res = await apiFetch(req.url, req.init);
      const json = await res.json().catch(() => null);
      if (res.ok) {
        const parsed = parseLinkResult(json);
        if (parsed.ok) {
          return { ok: true, toastSuccess: () => toast.success(t('비밀번호 재설정 링크를 생성했습니다.')), linkData: { ...parsed, email } };
        }
        toast.error(portalErrorText('LINK_NOT_AVAILABLE', t));
        return { ok: false };
      }
      toast.error(portalErrorText(parseErrorCode(json), t));
      return { ok: false };
    });
  }, [apiFetch, runMutation, t]);

  const revoke = useCallback(async (inviteId: string): Promise<boolean> => {
    return runMutation(async () => {
      const req = buildRevokeRequest(inviteId, crypto.randomUUID());
      const res = await apiFetch(req.url, req.init);
      const json = await res.json().catch(() => null);
      if (res.ok) {
        return { ok: true, toastSuccess: () => toast.success(t('초대를 취소했습니다.')) };
      }
      toast.error(portalErrorText(parseErrorCode(json), t));
      return { ok: false };
    });
  }, [apiFetch, runMutation, t]);

  const disable = useCallback(async (uid: string, reason: string): Promise<boolean> => {
    return runMutation(async () => {
      const req = buildDisableRequest(uid, reason);
      const res = await apiFetch(req.url, req.init);
      const json = await res.json().catch(() => null);
      if (res.ok) {
        return { ok: true, toastSuccess: () => toast.success(t('담당자를 사용 중지했습니다.')) };
      }
      toast.error(portalErrorText(parseErrorCode(json), t));
      return { ok: false };
    });
  }, [apiFetch, runMutation, t]);

  const setShowLedger = useCallback(async (next: boolean): Promise<boolean> => {
    return runMutation(async () => {
      const req = buildSettingsRequest(next);
      const res = await apiFetch(req.url, req.init);
      const json = await res.json().catch(() => null);
      if (res.ok) {
        return { ok: true, toastSuccess: () => toast.success(t('포털 설정을 저장했습니다.')) };
      }
      toast.error(portalErrorText(parseErrorCode(json), t));
      return { ok: false };
    });
  }, [apiFetch, runMutation, t]);

  return {
    data, status, errorCode: errorCode ?? '', busy, linkResult,
    reload, invite, resend, revoke, resetLink, disable, setShowLedger, clearLinkResult,
  };
}
