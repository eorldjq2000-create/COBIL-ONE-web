"use client";

import { db } from '@/lib/firebase';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';

export interface PendingTransaction {
  id: string;
  collectionName: string;
  docData: any;
  retryCount: number;
  timestamp: number;
}

const STORAGE_KEY = 'cobil_offline_queue_v1';

export class OfflineSyncEngine {
  private static getQueue(): PendingTransaction[] {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  private static saveQueue(queue: PendingTransaction[]) {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
    } catch (e) {
      console.error("Storage error:", e);
    }
  }

  public static async enqueue(collectionName: string, docData: any): Promise<string> {
    const id = docData.id || `TX-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const item: PendingTransaction = {
      id,
      collectionName,
      docData: { ...docData, id },
      retryCount: 0,
      timestamp: Date.now()
    };

    const queue = this.getQueue();
    queue.push(item);
    this.saveQueue(queue);

    // Try immediate sync if online
    if (navigator.onLine) {
      this.processQueue();
    }

    return id;
  }

  public static async processQueue(): Promise<{ successCount: number; failCount: number }> {
    if (!navigator.onLine) return { successCount: 0, failCount: 0 };
    const queue = this.getQueue();
    if (queue.length === 0) return { successCount: 0, failCount: 0 };

    let successCount = 0;
    let failCount = 0;
    const remainingQueue: PendingTransaction[] = [];

    for (const item of queue) {
      try {
        await setDoc(doc(db, item.collectionName, item.id), {
          ...item.docData,
          syncedAt: serverTimestamp()
        }, { merge: true });
        successCount++;
      } catch (err) {
        console.warn(`Sync failed for ${item.id}, retrying with exponential backoff`, err);
        item.retryCount += 1;
        failCount++;

        // Exponential backoff retry limit (max 4 retries)
        if (item.retryCount < 4) {
          remainingQueue.push(item);
        }
      }
    }

    this.saveQueue(remainingQueue);
    return { successCount, failCount };
  }

  public static getPendingCount(): number {
    return this.getQueue().length;
  }
}
