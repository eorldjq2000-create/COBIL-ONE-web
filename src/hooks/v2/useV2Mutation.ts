'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { resourcePath, v2Mutate, type V2Context } from '@/lib/v2/client';

interface MutationOptions {
  id?: string;
  method?: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  action?: 'transition' | 'cancel';
  retries?: number;
  headers?: HeadersInit;
}
interface MutationState<T> { scope: string; data: T | null; error: Error | null; loading: boolean }

export function useV2Mutation<T = unknown>(resource: string, context: V2Context = {}) {
  const { companyId, branchId, lang, navigate } = context;
  const scope = JSON.stringify([resource, companyId, branchId]);
  const [state, setState] = useState<MutationState<T>>({ scope, data: null, error: null, loading: false });
  const mounted = useRef(false);
  const controllers = useRef(new Set<AbortController>());
  const latest = useRef(0);
  useEffect(() => {
    mounted.current = true;
    setState((previous) => previous.scope === scope ? previous : { scope, data: null, error: null, loading: false });
    return () => {
      mounted.current = false;
      for (const request of controllers.current) request.abort();
      controllers.current.clear();
    };
  }, [scope]);

  const mutate = useCallback(async (input: unknown, options: MutationOptions = {}): Promise<T> => {
    if (!mounted.current) throw new DOMException('Component unmounted', 'AbortError');
    const request = new AbortController();
    controllers.current.add(request);
    const sequence = ++latest.current;
    setState((previous) => ({ scope, data: previous.scope === scope ? previous.data : null, error: null, loading: true }));
    try {
      const path = `${resourcePath(resource, options.id)}${options.action ? `/${options.action}` : ''}`;
      const data = await v2Mutate<T>(path, {
        method: options.method ?? 'POST', body: input === undefined ? undefined : JSON.stringify(input),
        headers: options.headers, signal: request.signal, companyId, branchId, lang, navigate,
      }, { retries: options.retries });
      if (mounted.current && !request.signal.aborted && sequence === latest.current) setState((previous) => ({ ...previous, data }));
      return data;
    } catch (error) {
      if (mounted.current && !request.signal.aborted && sequence === latest.current) {
        setState((previous) => ({ ...previous, error: error instanceof Error ? error : new Error('Request failed') }));
      }
      throw error;
    } finally {
      controllers.current.delete(request);
      if (mounted.current && !request.signal.aborted) setState((previous) => ({ ...previous, loading: controllers.current.size > 0 }));
    }
  }, [resource, companyId, branchId, lang, navigate, scope]);
  const current = state.scope === scope ? state : { data: null, error: null, loading: false };
  return { data: current.data, error: current.error, loading: current.loading, mutate };
}
