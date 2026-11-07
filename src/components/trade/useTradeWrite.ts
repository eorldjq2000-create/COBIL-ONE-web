'use client';

import { useRef } from 'react';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { V2Error } from '@/lib/v2/client';
import { useTradeContext } from './TradeV2Provider';

type Options = { id?: string; method?: 'POST' | 'PATCH'; action?: 'transition' | 'cancel' };
export function useTradeWrite(resource: string) {
  const context = useTradeContext();
  const mutation = useV2Mutation<unknown>(resource, context);
  const pending = useRef(false);
  const requestKey = useRef<{ signature: string; key: string } | null>(null);
  const write = async (body: unknown, options: Options = {}, validate?: (value: unknown) => unknown) => {
    if (pending.current) return { ok: false as const, code: 'BUSY' };
    pending.current = true;
    const signature = JSON.stringify([context.companyId, context.branchId, body, options]);
    if (requestKey.current?.signature !== signature) requestKey.current = { signature, key: crypto.randomUUID() };
    try {
      const value = await mutation.mutate(body, { ...options, headers: { 'Idempotency-Key': requestKey.current.key } });
      validate?.(value);
      requestKey.current = null;
      return { ok: true as const, value };
    } catch (error) {
      return { ok: false as const, code: error instanceof V2Error ? error.code : 'REQUEST_FAILED' };
    } finally { pending.current = false; }
  };
  return { busy: mutation.loading, write };
}
