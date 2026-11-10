'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { v2Fetch } from '@/lib/v2/client';
import { useAuth } from '@/contexts/AuthContext';
import { EdiPartner, buildPatchBody } from '@/components/SCM/edi/ediPartner.logic';

function normalizePartner(raw: any): EdiPartner {
  const rev = raw.row_version ?? raw.rev ?? 1;
  const sec = Boolean(raw.credential_set ?? raw.has_secret);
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
    rev, row_version: rev, has_secret: sec, credential_set: sec,
  };
}

export function useEdiPartners(initialPartnerId?: string | null, overrideCompanyId?: string) {
  const isMounted = useRef(true);
  const cRef = useRef<{ sig: string; key: string } | null>(null), uRef = useRef<{ sig: string; key: string } | null>(null);
  const tRef = useRef<{ sig: string; key: string } | null>(null), aRef = useRef<{ sig: string; key: string } | null>(null);
  const sRef = useRef<{ sig: string; key: string } | null>(null), dRef = useRef<{ sig: string; key: string } | null>(null);
  const { appUser } = useAuth();
  const companyId = overrideCompanyId || appUser?.company_id || appUser?.company_code || undefined;

  const getIdem = (ref: { current: { sig: string; key: string } | null }, m: string, p: string, b: string, k?: string) => {
    if (k) return k;
    const sig = JSON.stringify([m, p, b]);
    if (!ref.current || ref.current.sig !== sig) ref.current = { sig, key: crypto.randomUUID() };
    return ref.current.key;
  };

  const [partners, setPartners] = useState<EdiPartner[]>([]), [currentPartner, setCurrentPartner] = useState<EdiPartner | null>(null);
  const [isLoading, setIsLoading] = useState(false), [isActionLoading, setIsActionLoading] = useState(false);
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
    if (initialPartnerId) loadPartner(initialPartnerId); else setCurrentPartner(null);
  }, [initialPartnerId, loadPartner]);

  const createPartner = useCallback(async (body: Record<string, any>, idemKey?: string) => {
    safeAction(true); safeError(null);
    try {
      const v2Payload: Record<string, any> = {
        party_id: body.party_id || body.client_id,
        partner_code: body.partner_code || body.sender_id || `EDI-${(body.client_id || '').slice(0, 8)}`,
        schema_version: body.schema_version || body.format || 'X12_004010',
        transport: body.transport || 'PORTAL', sender_id: body.sender_id || null,
        receiver_id: body.receiver_id || null, format: body.format || 'X12_004010',
        require_lot: Boolean(body.require_lot), default_branch_uid: body.default_branch_uid || null,
      };
      if (body.transport === 'SFTP' && body.sftp) {
        v2Payload.sftp = {
          host: body.sftp.host, port: Number(body.sftp.port), user: body.sftp.user,
          path_in: body.sftp.path_in, path_out: body.sftp.path_out, host_key_sha256: body.sftp.host_key_sha256,
        };
      } else if (body.transport === 'VAN') { v2Payload.van = { provider: 'MOCK' }; }
      const bStr = JSON.stringify(v2Payload);
      const key = getIdem(cRef, 'POST', '/api/v2/r/edi-partners', bStr, idemKey);
      const data = await v2Fetch<any>('/api/v2/r/edi-partners', {
        method: 'POST', headers: { 'Idempotency-Key': key }, body: bStr, companyId,
      });
      cRef.current = null;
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
      const p = `/api/v2/r/edi-partners/${id}`;
      const b = JSON.stringify({ ...restPatch, row_version: rowVersion });
      const key = getIdem(uRef, 'PATCH', p, b);
      await v2Fetch(p, { method: 'PATCH', headers: { 'Idempotency-Key': key }, body: b, companyId });
      uRef.current = null;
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
      const p = `/api/v2/r/edi-partners/${id}/transition`;
      const b = JSON.stringify({ from: currentPartner.status, to: targetMap[action] || action });
      const key = getIdem(tRef, 'POST', p, b);
      await v2Fetch(p, { method: 'POST', headers: { 'Idempotency-Key': key }, body: b, companyId });
      tRef.current = null;
      await loadPartner(id); await reload();
      return { ok: true };
    } catch (err: any) { safeError(err?.code || 'INTERNAL_ERROR'); return { ok: false, error: err?.code || 'INTERNAL_ERROR' }; }
    finally { safeAction(false); }
  }, [companyId, currentPartner, loadPartner, reload, safeAction, safeError]);

  const archivePartner = useCallback(async (id: string, _rev?: number) => {
    safeAction(true); safeError(null);
    try {
      const p = `/api/v2/r/edi-partners/${id}/cancel`;
      const b = JSON.stringify({ reason: 'EDI 파트너 삭제' });
      const key = getIdem(aRef, 'POST', p, b);
      await v2Fetch(p, { method: 'POST', headers: { 'Idempotency-Key': key }, body: b, companyId });
      aRef.current = null;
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
      const ref = /^[A-Z][A-Z0-9_]{2,63}$/.test(value) ? value : `CREDENTIAL_${kind.toUpperCase()}_${id.replace(/[^A-Za-z0-9]/g, '_').slice(0, 16).toUpperCase()}`;
      const rowVersion = (currentPartner as any)?.row_version ?? currentPartner?.rev ?? 1;
      const p = `/api/v2/edi/partners/${id}/credentials`;
      const b = JSON.stringify({ row_version: rowVersion, credential_ref: ref });
      await v2Fetch(p, { method: 'POST', headers: { 'Idempotency-Key': getIdem(sRef, 'POST', p, b) }, body: b, companyId });
      sRef.current = null;
      await loadPartner(id); return { ok: true };
    } catch (err: any) { safeError(err?.code || 'INTERNAL_ERROR'); return { ok: false, error: err?.code || 'INTERNAL_ERROR' }; }
    finally { safeAction(false); }
  }, [companyId, currentPartner, loadPartner, safeAction, safeError]);

  const deleteSecret = useCallback(async (id: string) => {
    safeAction(true); safeError(null);
    try {
      const rowVersion = (currentPartner as any)?.row_version ?? currentPartner?.rev ?? 1;
      const p = `/api/v2/edi/partners/${id}/credentials`;
      const b = JSON.stringify({ row_version: rowVersion, credential_ref: 'NONE' });
      await v2Fetch(p, { method: 'POST', headers: { 'Idempotency-Key': getIdem(dRef, 'POST', p, b) }, body: b, companyId }).catch(() => null);
      dRef.current = null;
      await loadPartner(id); return { ok: true };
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
