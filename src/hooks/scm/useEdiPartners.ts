'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { v2Fetch } from '@/lib/v2/client';
import { useAuth } from '@/contexts/AuthContext';
import { EdiPartner, buildPatchBody } from '@/components/SCM/edi/ediPartner.logic';

function normalizePartner(raw: any): EdiPartner {
  return {
    ...raw,
    partner_id: raw.id || raw.partner_id || '',
    client_id: raw.party_id || raw.client_id || '',
    client_name: raw.client_name || raw.partner_code || raw.party_id || raw.client_id || '',
    transport: raw.transport || 'PORTAL',
    sender_id: raw.sender_id || '',
    receiver_id: raw.receiver_id || '',
    format: raw.format || 'X12_004010',
    require_lot: Boolean(raw.require_lot),
    status: raw.status || 'SETUP',
    rev: raw.row_version ?? raw.rev ?? 1,
    row_version: raw.row_version ?? raw.rev ?? 1,
    has_secret: Boolean(raw.credential_set ?? raw.has_secret),
    credential_set: Boolean(raw.credential_set ?? raw.has_secret),
  };
}

export function useEdiPartners(initialPartnerId?: string | null, overrideCompanyId?: string) {
  const isMounted = useRef(true);
  const { appUser } = useAuth();
  const companyId = overrideCompanyId || appUser?.company_id || appUser?.company_code || undefined;

  const [partners, setPartners] = useState<EdiPartner[]>([]);
  const [currentPartner, setCurrentPartner] = useState<EdiPartner | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    isMounted.current = true;
    return () => { isMounted.current = false; };
  }, []);

  const safeLoading = useCallback((v: boolean) => { if (isMounted.current) setIsLoading(v); }, []);
  const safeAction = useCallback((v: boolean) => { if (isMounted.current) setIsActionLoading(v); }, []);
  const safeError = useCallback((v: string | null) => { if (isMounted.current) setError(v); }, []);

  const reload = useCallback(async () => {
    safeLoading(true); safeError(null);
    try {
      const data = await v2Fetch<{ rows: any[] }>('/api/v2/r/edi-partners?limit=200', { method: 'GET', companyId });
      const rows = Array.isArray(data?.rows) ? data.rows : [];
      if (isMounted.current) setPartners(rows.map(normalizePartner));
    } catch (err: any) { safeError(err?.code || 'INTERNAL_ERROR'); }
    finally { safeLoading(false); }
  }, [companyId, safeLoading, safeError]);

  const loadPartner = useCallback(async (id: string) => {
    safeLoading(true); safeError(null);
    try {
      const data = await v2Fetch<any>(`/api/v2/r/edi-partners/${id}`, { method: 'GET', companyId });
      if (!data) { safeError('NOT_FOUND'); return null; }
      const p = normalizePartner(data);
      if (isMounted.current) setCurrentPartner(p);
      return p;
    } catch (err: any) { safeError(err?.code || 'INTERNAL_ERROR'); return null; }
    finally { safeLoading(false); }
  }, [companyId, safeLoading, safeError]);

  useEffect(() => { reload(); }, [reload]);
  useEffect(() => {
    if (initialPartnerId) loadPartner(initialPartnerId);
    else setCurrentPartner(null);
  }, [initialPartnerId, loadPartner]);

  const createPartner = useCallback(async (body: Record<string, any>, idemKey: string) => {
    safeAction(true); safeError(null);
    try {
      const v2Payload: Record<string, any> = {
        party_id: body.party_id || body.client_id,
        partner_code: body.partner_code || body.sender_id || `EDI-${(body.client_id || '').slice(0, 8)}`,
        schema_version: body.schema_version || body.format || 'X12_004010',
        transport: body.transport || 'PORTAL',
        sender_id: body.sender_id || null, receiver_id: body.receiver_id || null,
        format: body.format || 'X12_004010', require_lot: Boolean(body.require_lot),
        default_branch_uid: body.default_branch_uid || null,
      };
      if (body.transport === 'SFTP' && body.sftp) {
        v2Payload.sftp = {
          host: body.sftp.host, port: Number(body.sftp.port), user: body.sftp.user,
          path_in: body.sftp.path_in, path_out: body.sftp.path_out, host_key_sha256: body.sftp.host_key_sha256,
        };
      } else if (body.transport === 'VAN') { v2Payload.van = { provider: 'MOCK' }; }
      const data = await v2Fetch<any>('/api/v2/r/edi-partners', {
        method: 'POST', headers: { 'Idempotency-Key': idemKey }, body: JSON.stringify(v2Payload), companyId,
      });
      await reload();
      return { ok: true, partner_id: (data?.id || data?.partner_id) as string };
    } catch (err: any) { safeError(err?.code || 'INTERNAL_ERROR'); return { ok: false, error: err?.code || 'INTERNAL_ERROR' }; }
    finally { safeAction(false); }
  }, [companyId, reload, safeAction, safeError]);

  const updatePartner = useCallback(async (id: string, form: Record<string, any>) => {
    if (!currentPartner) return { ok: false, error: 'NOT_FOUND' };
    safeAction(true); safeError(null);
    try {
      const patch = buildPatchBody(currentPartner, form);
      const rowVersion = (currentPartner as any)?.row_version ?? currentPartner.rev ?? 1;
      const { rev: _unusedRev, ...restPatch } = patch;
      await v2Fetch(`/api/v2/r/edi-partners/${id}`, {
        method: 'PATCH', body: JSON.stringify({ ...restPatch, row_version: rowVersion }), companyId,
      });
      await loadPartner(id); await reload();
      return { ok: true };
    } catch (err: any) { safeError(err?.code || 'INTERNAL_ERROR'); return { ok: false, error: err?.code || 'INTERNAL_ERROR' }; }
    finally { safeAction(false); }
  }, [companyId, currentPartner, loadPartner, reload, safeAction, safeError]);

  const transitionStatus = useCallback(async (id: string, action: 'TO_TEST' | 'GO_LIVE' | 'PAUSE' | 'RESUME') => {
    if (!currentPartner) return { ok: false, error: 'NOT_FOUND' };
    safeAction(true); safeError(null);
    try {
      const targetMap: Record<string, string> = { TO_TEST: 'TEST', GO_LIVE: 'LIVE', PAUSE: 'PAUSED', RESUME: 'LIVE' };
      await v2Fetch(`/api/v2/r/edi-partners/${id}/transition`, {
        method: 'POST', body: JSON.stringify({ from: currentPartner.status, to: targetMap[action] || action }), companyId,
      });
      await loadPartner(id); await reload();
      return { ok: true };
    } catch (err: any) { safeError(err?.code || 'INTERNAL_ERROR'); return { ok: false, error: err?.code || 'INTERNAL_ERROR' }; }
    finally { safeAction(false); }
  }, [companyId, currentPartner, loadPartner, reload, safeAction, safeError]);

  const archivePartner = useCallback(async (id: string, _rev?: number) => {
    safeAction(true); safeError(null);
    try {
      await v2Fetch(`/api/v2/r/edi-partners/${id}/cancel`, {
        method: 'POST', body: JSON.stringify({ reason: 'EDI 파트너 삭제' }), companyId,
      });
      if (isMounted.current) setCurrentPartner(null);
      await reload();
      return { ok: true };
    } catch (err: any) { safeError(err?.code || 'INTERNAL_ERROR'); return { ok: false, error: err?.code || 'INTERNAL_ERROR' }; }
    finally { safeAction(false); }
  }, [companyId, reload, safeAction, safeError]);

  const runConnectionTest = useCallback(async (_id: string) => {
    safeAction(true); safeError(null);
    try { return { ok: false, code: 'SERVICE_PREPARING', message: '실시간 연결 테스트 기능은 준비 중입니다' }; }
    finally { safeAction(false); }
  }, [safeAction, safeError]);

  const saveSecret = useCallback(async (id: string, kind: 'password' | 'private_key', value: string) => {
    safeAction(true); safeError(null);
    try {
      const ref = /^[A-Z][A-Z0-9_]{2,63}$/.test(value)
        ? value : `CREDENTIAL_${kind.toUpperCase()}_${id.replace(/[^A-Za-z0-9]/g, '_').slice(0, 16).toUpperCase()}`;
      const rowVersion = (currentPartner as any)?.row_version ?? currentPartner?.rev ?? 1;
      await v2Fetch(`/api/v2/edi/partners/${id}/credentials`, {
        method: 'POST', body: JSON.stringify({ row_version: rowVersion, credential_ref: ref }), companyId,
      });
      await loadPartner(id);
      return { ok: true };
    } catch (err: any) { safeError(err?.code || 'INTERNAL_ERROR'); return { ok: false, error: err?.code || 'INTERNAL_ERROR' }; }
    finally { safeAction(false); }
  }, [companyId, currentPartner, loadPartner, safeAction, safeError]);

  const deleteSecret = useCallback(async (id: string) => {
    safeAction(true); safeError(null);
    try {
      const rowVersion = (currentPartner as any)?.row_version ?? currentPartner?.rev ?? 1;
      await v2Fetch(`/api/v2/edi/partners/${id}/credentials`, {
        method: 'POST', body: JSON.stringify({ row_version: rowVersion, credential_ref: 'NONE' }), companyId,
      }).catch(() => null);
      await loadPartner(id);
      return { ok: true };
    } catch (err: any) { safeError(err?.code || 'INTERNAL_ERROR'); return { ok: false, error: err?.code || 'INTERNAL_ERROR' }; }
    finally { safeAction(false); }
  }, [companyId, currentPartner, loadPartner, safeAction, safeError]);

  return {
    partners, currentPartner, isLoading, isActionLoading, error,
    reload, loadPartner, createPartner, updatePartner, transitionStatus,
    archivePartner, runConnectionTest, saveSecret, deleteSecret,
    clearError: () => safeError(null), setCurrentPartner,
  };
}
