"use client";

import React, { createContext, useContext } from "react";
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
  const syncQueue = useOfflineSyncQueue();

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
