'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { V2Context } from '@/lib/v2/client';

export interface V2QueryContext extends V2Context { enabled?: boolean }
type Loader<T> = (signal: AbortSignal) => Promise<T>;
interface QueryState<T> { query: Loader<T>; data: T | null; error: Error | null; loading: boolean }

export function useV2Query<T>(load: Loader<T>, enabled = true) {
  const [state, setState] = useState<QueryState<T>>({ query: load, data: null, error: null, loading: enabled });
  const mounted = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const refetch = useCallback(async () => {
    if (!mounted.current || !enabled) return;
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    const active = () => mounted.current && !request.signal.aborted && controller.current === request;
    setState((previous) => ({ query: load, data: previous.query === load ? previous.data : null, error: null, loading: true }));
    try {
      const data = await load(request.signal);
      if (active()) setState({ query: load, data, error: null, loading: false });
    } catch (error) {
      if (active()) setState({ query: load, data: null, error: error instanceof Error ? error : new Error('Request failed'), loading: false });
    }
  }, [load, enabled]);

  useEffect(() => {
    mounted.current = true;
    void refetch();
    return () => { mounted.current = false; controller.current?.abort(); };
  }, [refetch]);

  // 회사·자원 변경 직후에도 이전 요청의 데이터를 새 범위에 표시하지 않는다.
  const current = state.query === load && enabled ? state : { data: null, error: null, loading: enabled };
  return { data: current.data, error: current.error, loading: current.loading, refetch };
}
