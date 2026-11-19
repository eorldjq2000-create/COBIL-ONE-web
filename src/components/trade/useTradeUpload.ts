import { useState, useCallback, useRef, useEffect } from 'react';
import { v2Fetch } from '@/lib/v2/client';
import type { TradeAccessView } from './tradeDocList.logic';
import { UploadStep, sha256Hex } from './tradeUpload.logic';

export type EstimateData = { pageCount: number; estimatedCoins: number; freeTrialLeft: number };

export function useTradeUpload(params: { access: TradeAccessView; onChanged: () => void }) {
  const { onChanged } = params;
  const [step, setStep] = useState<UploadStep>('IDLE');
  const [docId, setDocId] = useState<string | null>(null);
  const [rowVersion, setRowVersion] = useState<number | string | null>(null);
  const [errorCode, setErrorCode] = useState<string | undefined>(undefined);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<EstimateData | null>(null);
  const [busy, setBusy] = useState(false);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; };
  }, []);

  const reset = useCallback(() => {
    setStep('IDLE');
    setDocId(null);
    setRowVersion(null);
    setErrorCode(undefined);
    setErrorMessage(null);
    setEstimate(null);
    setBusy(false);
  }, []);

  const upload = useCallback(async (input: { docType: string; files: File[]; lcId: string | null }) => {
    const file = input.files[0];
    if (!file) return false;
    setBusy(true);
    setErrorCode(undefined);
    setErrorMessage(null);

    try {
      setStep('HASHING');
      const buf = await file.arrayBuffer();
      const hash = await sha256Hex(buf);
      if (!aliveRef.current) return false;

      setStep('REGISTERING');
      const docRes = await v2Fetch<{ id: string; row_version: number }>('/api/v2/r/trade-documents', {
        method: 'POST',
        body: JSON.stringify({
          trade_type: 'IMPORT',
          document_type: input.docType || 'BL',
        }),
      });
      const createdId = docRes.id;
      setDocId(createdId);

      setStep('UPLOADING');
      const intentRes = await v2Fetch<{ file_id: string; upload_url: string }>('/api/v2/files/upload-intent', {
        method: 'POST',
        body: JSON.stringify({
          original_name: file.name,
          mime_type: file.type || 'application/pdf',
          size_bytes: file.size,
          sha256: hash,
          owner_type: 'trade_document',
          owner_id: createdId,
          purpose: 'ATTACHMENT',
        }),
      });

      const targetUrl = intentRes.upload_url?.startsWith('/api/')
        ? intentRes.upload_url
        : `/api/v2/files/upload-stream?target=${encodeURIComponent(intentRes.upload_url || '')}`;
      await v2Fetch(targetUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: file,
      });

      setStep('CHECKING');
      await v2Fetch(`/api/v2/files/${encodeURIComponent(intentRes.file_id)}/complete`, {
        method: 'POST',
        body: JSON.stringify({}),
      });

      const docUrl = `/api/v2/r/trade-documents/${encodeURIComponent(createdId)}`;
      await v2Fetch(docUrl, { method: 'PATCH', body: JSON.stringify({ file_object_id: intentRes.file_id, row_version: docRes.row_version }) });
      const uploaded = await v2Fetch<{ row_version: number | string }>(`${docUrl}/transition`, { method: 'POST', body: JSON.stringify({ from: 'DRAFT', to: 'UPLOADED' }) });
      setRowVersion(uploaded.row_version);

      onChanged();
      setEstimate({ pageCount: 1, estimatedCoins: 10, freeTrialLeft: 0 });
      setStep('READY');
      return true;
    } catch (err: any) {
      if (!aliveRef.current) return false;
      setStep('ERROR');
      setErrorCode(err?.status ? String(err.status) : 'UPLOAD_FAILED');
      setErrorMessage(err?.message || null);
      return false;
    } finally {
      if (aliveRef.current) setBusy(false);
    }
  }, [onChanged]);

  const startRead = useCallback(async () => {
    if (!docId) return false;
    setBusy(true);
    setStep('EXTRACTING');
    try {
      await v2Fetch(`/api/v2/trade/documents/${encodeURIComponent(docId)}/extract`, {
        method: 'POST',
        body: JSON.stringify({
          row_version: rowVersion === null ? 1 : Number(rowVersion), // PGR129: 재개(resume) 경로는 목록 row_version 을 아직 받지 않아 옛 값 1 을 유지
          consent: true,
          provider_notice_version: '2026-11-01',
        }),
      });
      setStep('DONE');
      onChanged();
      return true;
    } catch (err: any) {
      if (!aliveRef.current) return false;
      setStep('ERROR');
      setErrorCode(err?.status ? String(err.status) : 'EXTRACT_FAILED');
      setErrorMessage(err?.message || null);
      return false;
    } finally {
      if (aliveRef.current) setBusy(false);
    }
  }, [docId, rowVersion, onChanged]);

  const resume = useCallback(async (id?: string) => {
    if (id) setDocId(id);
    setEstimate({ pageCount: 1, estimatedCoins: 10, freeTrialLeft: 0 });
    setStep('READY');
    return true;
  }, []);

  return { step, docId, errorCode, errorMessage, estimate, busy, upload, startRead, resume, reset };
}
