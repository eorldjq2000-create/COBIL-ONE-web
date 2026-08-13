"use client";

import { useMemo, useEffect, useState } from "react";
import { useOfflineSyncQueueContext } from "@/contexts/OfflineSyncQueueContext";

export function useOptimisticSync<T extends { id?: string }>(
  serverData: T[],
  collectionName: string
): T[] {
  const { pendingQueue } = useOfflineSyncQueueContext();
  const [reconciledMap, setReconciledMap] = useState<Record<string, string>>({});

  // 🚀 [Phase 9.0] Temp-ID Reconciliation Event Listener
  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleSyncResolved = (e: Event) => {
      const customEvent = e as CustomEvent<{ tempId: string; realId: string }>;
      const { tempId, realId } = customEvent.detail;
      setReconciledMap((prev) => ({ ...prev, [tempId]: realId }));
    };

    window.addEventListener("offline_sync_resolved", handleSyncResolved);
    return () => {
      window.removeEventListener("offline_sync_resolved", handleSyncResolved);
    };
  }, []);

  const optimisticData = useMemo(() => {
    if (!serverData) return [];
    
    // 불변성(Immutability) 유지를 위한 원본 배열 복사본 생성
    let result = [...serverData];

    // 해당 컬렉션의 작업만 필터링 후 시간순 정렬(안전 보장)
    const targetActions = pendingQueue
      .filter((action) => action.collectionName === collectionName)
      .sort((a, b) => a.timestamp - b.timestamp);

    for (const action of targetActions) {
      // 이미 해결된 Temp ID라면 서버가 준 진짜 ID를 타겟으로 삼음
      const actionId = `temp_${action.id}`;
      const targetDocId = reconciledMap[actionId] || action.docId || actionId;

      if (action.type === "CREATE") {
        result.push({
          ...action.data,
          id: targetDocId,
          _optimistic: true,
        } as T);
      } else if (action.type === "UPDATE" || action.type === "SET") {
        result = result.map((item) =>
          item.id === targetDocId
            ? { ...item, ...action.data, _optimistic: true }
            : item
        );
      } else if ((action as any).type === "DELETE") {
        result = result.filter((item) => item.id !== targetDocId);
      }
    }

    return result;
  }, [serverData, pendingQueue, collectionName, reconciledMap]);

  return optimisticData;
}
