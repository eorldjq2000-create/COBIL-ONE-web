import { useState, useEffect, useRef, useCallback } from 'react';
import { v2Fetch, V2Error } from '@/lib/v2/client';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { useTradeContext } from './TradeV2Provider';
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
} from './tradeDocList.logic';

export function useTradeDocList(params: { access: TradeAccessView }) {
  const { access } = params;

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
      const json = await v2Fetch<unknown>(req.url);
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
    } catch (err) {
      if (!aliveRef.current || currentSeq !== seqRef.current) return;
      const code = err instanceof V2Error ? String(err.status) : undefined;
      setStatus(code === '403' ? 'closed' : 'error');
      setErrorCode(code);
      if (isMore) setLoadingMore(false);
    }
  }, [access.v, access.w, tabState.tab, tabState.lcId]);

  useEffect(() => {
    fetchList(null, false);
  }, [fetchList]);

  const reload = useCallback(() => {
    fetchList(null, false);
  }, [fetchList]);

  const { companyId } = useTradeContext();
  useV2Realtime(companyId, ['trade_document'], reload);

  useEffect(() => {
    if (!access.v) return;
    let active = true;
    const fetchLcs = async () => {
      try {
        const req = buildLcListRequest();
        const json = await v2Fetch<unknown>(req.url);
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
  }, [access.v]);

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
