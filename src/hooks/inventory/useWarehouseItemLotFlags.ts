import { useState, useEffect, useRef } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { resolveLotFlags } from '@/components/inventory/lots/lotInputRows.logic';

const docCache = new Map<string, unknown | null>();

export function useWarehouseItemLotFlags(
  company_code: string | undefined,
  warehouseId: string,
  itemIds: string[]
): {
  flags: Record<string, { tracked: boolean | null; isFood: boolean }>;
  loading: boolean;
} {
  const [flags, setFlags] = useState<Record<string, { tracked: boolean | null; isFood: boolean }>>({});
  const [loading, setLoading] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const idsKey = itemIds.slice().sort().join(',');

  useEffect(() => {
    if (!company_code || !warehouseId || itemIds.length === 0) {
      setFlags({});
      setLoading(false);
      return;
    }

    let isCancelled = false;
    setLoading(true);

    const readDoc = async (itemId: string): Promise<unknown | null> => {
      const cacheKey = `${warehouseId}:${itemId}`;
      if (docCache.has(cacheKey)) {
        return docCache.get(cacheKey) ?? null;
      }
      const ref = doc(db, 'Companies', company_code, 'Lists', warehouseId, 'Items', itemId);
      const snap = await getDoc(ref);
      const data = snap.exists() ? snap.data() : null;
      docCache.set(cacheKey, data);
      return data;
    };

    resolveLotFlags(itemIds, readDoc)
      .then((resolved) => {
        if (!isCancelled && mountedRef.current) {
          setFlags(resolved);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!isCancelled && mountedRef.current) {
          const fallback: Record<string, { tracked: boolean | null; isFood: boolean }> = {};
          for (const id of itemIds) {
            fallback[id] = { tracked: null, isFood: false };
          }
          setFlags(fallback);
          setLoading(false);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [company_code, warehouseId, idsKey]);

  return { flags, loading };
}
