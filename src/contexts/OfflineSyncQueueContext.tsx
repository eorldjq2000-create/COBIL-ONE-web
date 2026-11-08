"use client";

import React, { createContext, useContext, useMemo } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useOfflineSyncQueue, PendingAction } from "@/hooks/useOfflineSyncQueue";

interface OfflineSyncQueueContextType {
  isOnline: boolean;
  pendingQueue: PendingAction[];
  pendingQueueCount: number;
  enqueueAction: (action: Omit<PendingAction, "id" | "timestamp">) => Promise<void>;
  flushQueue: () => Promise<void>;
}

const OfflineSyncQueueContext = createContext<OfflineSyncQueueContextType | null>(null);

export function OfflineSyncQueueProvider({ children }: { children: React.ReactNode }) {
  const { appUser } = useAuth();

  const options = useMemo(() => {
    return {
      authUserId: appUser?.uid ?? null,
      companyId: appUser?.companyId ?? appUser?.company_id ?? null,
      branchId: appUser?.branchId ?? appUser?.branch_id ?? null,
    };
  }, [appUser?.uid, appUser?.companyId, appUser?.company_id, appUser?.branchId, appUser?.branch_id]);

  const syncQueue = useOfflineSyncQueue(options);

  return (
    <OfflineSyncQueueContext.Provider value={syncQueue}>
      {children}
    </OfflineSyncQueueContext.Provider>
  );
}

export function useOfflineSyncQueueContext() {
  const context = useContext(OfflineSyncQueueContext);
  if (!context) {
    throw new Error("useOfflineSyncQueueContext must be used within an OfflineSyncQueueProvider");
  }
  return context;
}
