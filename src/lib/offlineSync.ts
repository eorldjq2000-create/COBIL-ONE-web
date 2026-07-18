import Dexie, { Table } from 'dexie';

export interface MESEvent {
  id?: number;
  eventId: string;
  workerId: string;
  processId: string;
  action: 'START' | 'END';
  timestamp: string; // ISO
  synced: 0 | 1; // 0: Pending, 1: Synced
  retryCount: number;
}

export class MESDatabase extends Dexie {
  events!: Table<MESEvent, number>;

  constructor() {
    super('MESDatabase');
    // Schema definition
    this.version(1).stores({
      events: '++id, eventId, workerId, processId, action, synced, timestamp'
    });
  }
}

export const mesDb = new MESDatabase();

export async function addMESEvent(event: Omit<MESEvent, 'id' | 'synced' | 'retryCount'>) {
  try {
    await mesDb.events.add({
      ...event,
      synced: 0,
      retryCount: 0
    });
    console.log('[OfflineSync] MES Event buffered locally:', event.eventId);
  } catch (error) {
    console.error('[OfflineSync] Failed to buffer event:', error);
    throw error;
  }
}

export async function getPendingEvents() {
  return await mesDb.events.where('synced').equals(0).toArray();
}

export async function markEventAsSynced(id: number) {
  await mesDb.events.update(id, { synced: 1 });
}
