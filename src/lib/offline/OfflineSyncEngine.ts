"use client";

import { db } from '@/lib/firebase';
import { isLocalInstallMode } from '@/lib/local/localMode';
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
    } catch { return []; }
  }

  private static saveQueue(queue: PendingTransaction[]) {
    if (typeof window === 'undefined') return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(queue)); } catch {}
  }

  public static getAllItems(): PendingTransaction[] { return this.getQueue(); }

  public static removeItem(id: string): boolean {
    this.saveQueue(this.getQueue().filter(i => i.id !== id));
    return true;
  }

  public static updateItem(id: string, newDocData: any): boolean {
    const queue = this.getQueue().map(i => i.id === id ? { ...i, docData: { ...i.docData, ...newDocData } } : i);
    this.saveQueue(queue);
    return true;
  }

  public static async enqueue(collectionName: string, docData: any): Promise<string> {
    const id = docData.id || `TX-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const queue = this.getQueue();
    queue.push({ id, collectionName, docData: { ...docData, id }, retryCount: 0, timestamp: Date.now() });
    this.saveQueue(queue);
    if (navigator.onLine) this.processQueue();
    return id;
  }

  public static async processQueue(): Promise<{ successCount: number; failCount: number; summary: Record<string, number> }> {
    if (isLocalInstallMode() || !db || !navigator.onLine) return { successCount: 0, failCount: 0, summary: {} };
    const queue = this.getQueue();
    if (queue.length === 0) return { successCount: 0, failCount: 0, summary: {} };

    let successCount = 0;
    let failCount = 0;
    const summary: Record<string, number> = {};
    const remainingQueue: PendingTransaction[] = [];

    for (const item of queue) {
      try {
        await setDoc(doc(db, item.collectionName, item.id), { ...item.docData, syncedAt: serverTimestamp() }, { merge: true });
        successCount++;
        summary[item.collectionName] = (summary[item.collectionName] || 0) + 1;
      } catch {
        item.retryCount += 1;
        failCount++;
        if (item.retryCount < 4) remainingQueue.push(item);
      }
    }

    this.saveQueue(remainingQueue);
    return { successCount, failCount, summary };
  }

  public static getPendingCount(): number { return this.getQueue().length; }
}
