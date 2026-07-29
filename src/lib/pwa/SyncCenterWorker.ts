import { IDBPDatabase } from 'idb';

interface OfflineItem {
  id: string;
  timestamp: number;
  collection: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE';
  payload: any;
  requiresManualReview?: boolean;
}

export const processOfflineQueue = async (db: IDBPDatabase, syncToFirebase: (item: OfflineItem) => Promise<void>) => {
  if (!db.objectStoreNames.contains('offlineQueue')) return;
  
  const tx = db.transaction('offlineQueue', 'readwrite');
  const store = tx.objectStore('offlineQueue');
  const allItems = (await store.getAll()) as OfflineItem[];
  
  const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
  const now = Date.now();
  
  for (const item of allItems) {
    if (now - item.timestamp > SEVEN_DAYS_MS) {
      if (!item.requiresManualReview) {
        // Flag for manual review instead of auto-syncing or deleting
        item.requiresManualReview = true;
        await store.put(item);
      }
      continue; // Skip auto-syncing
    }
    
    if (item.requiresManualReview) {
      // If it already requires review, skip auto sync
      continue;
    }

    try {
      await syncToFirebase(item);
      await store.delete(item.id);
    } catch (e) {
      console.error('Failed to sync offline item:', e);
    }
  }
  
  await tx.done;
};
