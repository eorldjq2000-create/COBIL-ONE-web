import { useState, useCallback } from 'react';
import type { TradeAccessView } from './tradeDocList.logic';
import type { DocView } from './tradeDocDetail.logic';

export interface FileState { url: string | null; mime: string | null; status: 'idle' | 'loading' | 'ready' | 'error'; }
export interface LcCheckState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  items: Array<{ rule: string; docValue: string; lcValue: string; result: 'MATCH' | 'CANDIDATE' | 'UNVERIFIABLE'; note: string }>;
  counts: { match: number; candidate: number; unverifiable: number };
  usesUnconfirmed: boolean;
  errorCode?: string;
  docRefs?: Array<{ id: string; rev: number }>;
}

export function useTradeDocPanels(_doc: DocView | null, _access: TradeAccessView) {
  const [files] = useState<FileState[]>([]);
  const [lcState] = useState<LcCheckState>({
    status: 'idle', items: [], counts: { match: 0, candidate: 0, unverifiable: 0 }, usesUnconfirmed: false,
  });
  const [lcDocs] = useState<Array<{ id: string; docType: string; status: string; keyValue: string }>>([]);
  const [lcNumber] = useState<string | null>(null);

  const [tracking] = useState<{
    status: 'idle' | 'loading' | 'ready' | 'error';
    data?: { blNumber: string; cargMtNo: string; prcsStts: string; vessel: string | null; carrier: string | null };
    errorCode?: string; errorMessage?: string;
  }>({ status: 'idle' });

  const loadFile = useCallback(async () => {}, []);
  const runLcCheck = useCallback(async (_opts?: { presentationDate?: string; withOthers?: boolean }) => {}, []);
  const saveLcCheck = useCallback(async (_opts?: { presentationDate?: string; withOthers?: boolean }) => false, []);
  const loadTracking = useCallback(async () => {}, []);

  return {
    files, loadFile, lcState, lcDocs, lcNumber, runLcCheck, saveLcCheck, tracking, loadTracking,
  };
}
