'use client';

import { useEffect, useRef, useState } from 'react';
import { subscribeCompanyChanges } from '@/lib/v2/realtime';

export function useV2Realtime(companyId: string | null | undefined, resourceTypes: readonly string[], refetch: () => unknown) {
  const latestRefetch = useRef(refetch);
  const [error, setError] = useState<Error | null>(null);
  const typesKey = JSON.stringify([...new Set(resourceTypes)].sort());
  useEffect(() => { latestRefetch.current = refetch; }, [refetch]);
  useEffect(() => {
    if (!companyId?.trim()) return;
    const types = new Set<string>(JSON.parse(typesKey));
    if (types.size === 0) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let unsubscribe: (() => void) | undefined;
    setError(null);
    try {
      unsubscribe = subscribeCompanyChanges(companyId, (change) => {
        if (!active || !types.has(change.resource_type)) return;
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (!active) return;
          const fail = (cause: unknown) => {
            if (active) setError(cause instanceof Error ? cause : new Error('Refetch failed'));
          };
          try { Promise.resolve(latestRefetch.current()).catch(fail); }
          catch (cause) { fail(cause); }
        }, 250);
      }, (cause) => { if (active) setError(cause); });
    } catch (cause) { setError(cause instanceof Error ? cause : new Error('Subscription failed')); }
    return () => { active = false; clearTimeout(timer); unsubscribe?.(); };
  }, [companyId, typesKey]);
  return error;
}
