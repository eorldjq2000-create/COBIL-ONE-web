import { useState, useEffect, useRef, useCallback } from 'react';
import { useApiClient } from '@/lib/apiClient';
import {
  TradeAccessView,
  TradeTab,
  ListRow,
  buildListRequest,
  buildLcListRequest,
  parseListResponse,
  parseLcListResponse,
  selectTab as selectTabLogic,
  selectLc as selectLcLogic,
  mergePages,
  isNotOpen,
  parseErrorCode,
} from './tradeDocList.logic';

export function useTradeDocList(params: { access: TradeAccessView }) {
  const { access } = params;
  const apiFetch = useApiClient();

  const [rows, setRows] = useState<ListRow[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'closed'>(
    access.v || access.w ? 'loading' : 'closed'
  );
  const [errorCode, setErrorCode] = useState<string | undefined>(undefined);
  const [tabState, setTabState] = useState<{ tab: TradeTab; lcId: string | null }>({ tab: 'ALL', lcId: null });
  const [lcs, setLcs] = useState<{ id: string; lcNumber: string }[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const aliveRef = useRef(true);
  const seqRef = useRef(0);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const fetchList = useCallback(async (cursor: string | null, isMore: boolean) => {
    if (!access.v && !access.w) {
      setStatus('closed');
      return;
    }
    const currentSeq = ++seqRef.current;
    if (!isMore) {
      setStatus('loading');
      setErrorCode(undefined);
    } else {
      setLoadingMore(true);
    }

    try {
      const req = buildListRequest({ tab: tabState.tab, lcId: tabState.lcId, cursor });
      const res = await apiFetch(req.url, req.init);
      if (!aliveRef.current || currentSeq !== seqRef.current) return;

      if (!res.ok) {
        let code: string | undefined;
        try {
          code = parseErrorCode(await res.json());
        } catch {
          code = undefined;
        }
        if (isNotOpen(code)) {
          setStatus('closed');
        } else {
          setStatus('error');
        }
        setErrorCode(code);
        if (isMore) setLoadingMore(false);
        return;
      }

      const json = await res.json();
      if (!aliveRef.current || currentSeq !== seqRef.current) return;

      const parsed = parseListResponse(json);
      if (!parsed.ok) {
        setStatus('error');
        setErrorCode(undefined);
        if (isMore) setLoadingMore(false);
        return;
      }

      if (isMore) {
        setRows(prev => mergePages(prev, parsed.docs));
        setLoadingMore(false);
      } else {
        setRows(parsed.docs);
        setStatus('ready');
      }
      setNextCursor(parsed.nextCursor);
    } catch {
      if (!aliveRef.current || currentSeq !== seqRef.current) return;
      setStatus('error');
      setErrorCode(undefined);
      if (isMore) setLoadingMore(false);
    }
  }, [access.v, access.w, tabState.tab, tabState.lcId, apiFetch]);

  useEffect(() => {
    fetchList(null, false);
  }, [fetchList]);

  useEffect(() => {
    if (!access.v) return;
    let active = true;
    const fetchLcs = async () => {
      try {
        const req = buildLcListRequest();
        const res = await apiFetch(req.url, req.init);
        if (!active || !res.ok) return;
        const json = await res.json();
        if (!active) return;
        const parsed = parseLcListResponse(json);
        if (parsed.ok) setLcs(parsed.lcs);
      } catch {
        // silently fallback to empty lcs
      }
    };
    fetchLcs();
    return () => {
      active = false;
    };
  }, [access.v, apiFetch]);

  const selectTab = useCallback((newTab: TradeTab) => {
    setTabState(prev => selectTabLogic(prev, newTab));
  }, []);

  const selectLc = useCallback((newLcId: string | null) => {
    setTabState(prev => selectLcLogic(prev, newLcId));
  }, []);

  const loadMore = useCallback(() => {
    if (nextCursor !== null && !loadingMore) {
      fetchList(nextCursor, true);
    }
  }, [nextCursor, loadingMore, fetchList]);

  const reload = useCallback(() => {
    fetchList(null, false);
  }, [fetchList]);

  return {
    rows,
    status,
    errorCode,
    tab: tabState.tab,
    lcId: tabState.lcId,
    lcs,
    nextCursor,
    loadingMore,
    selectTab,
    selectLc,
    loadMore,
    reload,
  };
}
