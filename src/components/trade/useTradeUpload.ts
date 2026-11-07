import { useState, useCallback } from 'react';
import type { TradeAccessView } from './tradeDocList.logic';
import type { UploadStep } from './tradeUpload.logic';

export type EstimateData = { pageCount: number; estimatedCoins: number; freeTrialLeft: number };

export function useTradeUpload(_params: { access: TradeAccessView; onChanged: () => void }) {
  const [step, setStep] = useState<UploadStep>('IDLE');
  const [docId, setDocId] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | undefined>(undefined);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<EstimateData | null>(null);
  const [busy, setBusy] = useState(false);

  const reset = useCallback(() => {
    setStep('IDLE'); setErrorCode(undefined); setErrorMessage(null); setEstimate(null);
  }, []);

  const upload = useCallback(async () => false, []);
  const startRead = useCallback(async () => false, []);
  const resume = useCallback(async (_id?: string) => false, []);

  return { step, docId, errorCode, errorMessage, estimate, busy, upload, startRead, resume, reset };
}
