import { useState, useRef, useEffect, useCallback } from 'react';
import { useApiClient } from '@/lib/apiClient';
import {
  validateFiles, buildCreateBody, newIdemKey,
  shouldRenewKey, makeSignature, hashFilesForUpload, UploadStep, Signature,
} from './tradeUpload.logic';
import {
  buildCreateRequest, buildUploadedRequest, buildExtractRequest, buildAdvanceRequest,
  buildPutRequest, parseCreateResponse, parseUploadedResponse, parseExtractResponse, retryAfterSec,
} from './tradeUploadRequests';
import { TradeAccessView, parseErrorCode } from './tradeDocList.logic';

export type EstimateData = { pageCount: number; estimatedCoins: number; freeTrialLeft: number };

export function useTradeUpload(params: { access: TradeAccessView; onChanged: () => void }) {
  const { onChanged } = params;
  const apiFetch = useApiClient();

  const [step, setStep] = useState<UploadStep>('IDLE');
  const [docId, setDocId] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | undefined>(undefined);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<EstimateData | null>(null);
  const [busy, setBusy] = useState(false);

  const busyRef = useRef(false);
  const aliveRef = useRef(true);
  const keyRef = useRef<string | null>(null);
  const sigRef = useRef<Signature | null>(null);

  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; };
  }, []);

  const reset = useCallback(() => {
    setStep('IDLE'); setErrorCode(undefined); setErrorMessage(null); setEstimate(null);
  }, []);

  const checkUploaded = useCallback(async (id: string): Promise<boolean> => {
    const upReq = buildUploadedRequest(id);
    const upRes = await apiFetch(upReq.url, upReq.init);
    if (!aliveRef.current) return false;
    let upJson: unknown;
    try { upJson = await upRes.json(); } catch { upJson = null; }
    const upParsed = parseUploadedResponse(upJson);
    if (!upParsed.ok) {
      setErrorCode(parseErrorCode(upJson) || 'STORE_ERROR');
      setStep('ERROR');
      return false;
    }
    setEstimate({ pageCount: upParsed.pageCount, estimatedCoins: upParsed.estimatedCoins, freeTrialLeft: upParsed.freeTrialLeft });
    setStep('READY');
    return true;
  }, [apiFetch]);

  const upload = useCallback(async (input: { docType: string; files: File[]; lcId: string | null }): Promise<boolean> => {
    if (busyRef.current) return false;
    const val = validateFiles(input.files, k => k);
    if (!val.ok) {
      setErrorCode(val.code); setErrorMessage(val.message); setStep('ERROR');
      return false;
    }
    busyRef.current = true; setBusy(true); setErrorCode(undefined); setErrorMessage(null);

    try {
      setStep('HASHING');
      const hashedFiles = await hashFilesForUpload(input.files, () => aliveRef.current);
      if (!hashedFiles || !aliveRef.current) return false;

      const nextSig = makeSignature(input.docType, input.lcId, input.files);
      if (shouldRenewKey(sigRef.current, nextSig) || !keyRef.current) keyRef.current = newIdemKey();
      sigRef.current = nextSig;

      setStep('REGISTERING');
      const body = buildCreateBody({ docType: input.docType, files: hashedFiles, lcId: input.lcId });
      const creReq = buildCreateRequest(body, keyRef.current);
      const creRes = await apiFetch(creReq.url, creReq.init);
      if (!aliveRef.current) return false;

      let creJson: unknown;
      try { creJson = await creRes.json(); } catch { creJson = null; }
      const creParsed = parseCreateResponse(creJson, creRes.status);
      if (!creParsed.ok) {
        setErrorCode(parseErrorCode(creJson) || 'INVALID_INPUT');
        setStep('ERROR');
        return false;
      }

      setDocId(creParsed.docId);

      if (creParsed.replayedStatus) {
        const rs = creParsed.replayedStatus;
        if (rs !== 'UPLOADED') {
          if (['EXTRACTED', 'CONFIRMED', 'VOID', 'FAILED', 'EXTRACTING', 'RETRYING'].includes(rs)) {
            onChanged(); setStep('DONE'); return true;
          }
          setErrorCode('INVALID_STATUS'); setStep('ERROR'); return false;
        }
      } else if (creParsed.uploads) {
        setStep('UPLOADING');
        for (let i = 0; i < creParsed.uploads.length; i++) {
          const up = creParsed.uploads[i];
          const putReq = buildPutRequest(up.url, up.headers, input.files[i]);
          const putRes = await fetch(putReq.url, putReq.init);
          if (!aliveRef.current) return false;
          if (!putRes.ok) {
            setErrorCode('UPLOAD_PUT_FAILED'); setStep('ERROR'); return false;
          }
        }
      }

      setStep('CHECKING');
      const ok = await checkUploaded(creParsed.docId);
      if (ok) onChanged();
      return ok;
    } catch {
      if (aliveRef.current) { setErrorCode('STORE_ERROR'); setStep('ERROR'); }
      return false;
    } finally {
      busyRef.current = false;
      if (aliveRef.current) setBusy(false);
    }
  }, [apiFetch, onChanged, checkUploaded]);

  const startRead = useCallback(async (): Promise<boolean> => {
    if (step !== 'READY' || !docId || busyRef.current) return false;
    busyRef.current = true; setBusy(true); setErrorCode(undefined); setErrorMessage(null); setStep('EXTRACTING');

    try {
      const exReq = buildExtractRequest(docId);
      const exRes = await apiFetch(exReq.url, exReq.init);
      if (!aliveRef.current) return false;

      let exJson: unknown;
      try { exJson = await exRes.json(); } catch { exJson = null; }

      if (!exRes.ok) {
        const code = parseErrorCode(exJson);
        const retrySec = retryAfterSec(exRes.headers);
        setErrorCode(code);
        if (retrySec !== null) setErrorMessage(`${retrySec}초`);
        setStep('ERROR'); onChanged(); return false;
      }

      const exParsed = parseExtractResponse(exJson);
      if (!exParsed.ok) {
        setErrorCode('EXTRACT_FAILED'); setStep('ERROR'); onChanged(); return false;
      }

      if (exParsed.outcome === 'EXTRACTED') {
        setStep('DONE'); onChanged(); return true;
      }
      if (exParsed.outcome === 'RETRYING') {
        setStep('RETRYING');
        try {
          const advReq = buildAdvanceRequest(docId);
          await apiFetch(advReq.url, advReq.init);
        } catch { /* ignore advance error */ }
        setStep('DONE'); onChanged(); return true;
      }

      if (exParsed.outcome === 'FAILED') {
        const code = exParsed.refunded ? (exParsed.code || 'EXTRACT_FAILED') : 'EXTRACT_FAILED_NO_REFUND';
        setErrorCode(code); setStep('ERROR'); onChanged(); return false;
      }
      return false;
    } catch {
      if (aliveRef.current) { setErrorCode('EXTRACT_FAILED'); setStep('ERROR'); onChanged(); }
      return false;
    } finally {
      busyRef.current = false;
      if (aliveRef.current) setBusy(false);
    }
  }, [step, docId, apiFetch, onChanged]);

  const resume = useCallback(async (targetDocId: string): Promise<boolean> => {
    if (busyRef.current) return false;
    busyRef.current = true; setBusy(true); setErrorCode(undefined); setErrorMessage(null);
    setStep('CHECKING'); setDocId(targetDocId);

    try {
      return await checkUploaded(targetDocId);
    } catch {
      if (aliveRef.current) { setErrorCode('STORE_ERROR'); setStep('ERROR'); }
      return false;
    } finally {
      busyRef.current = false;
      if (aliveRef.current) setBusy(false);
    }
  }, [checkUploaded]);

  return { step, docId, errorCode, errorMessage, estimate, busy, upload, startRead, resume, reset };
}
