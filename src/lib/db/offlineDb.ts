import Dexie, { Table } from "dexie";

export interface OfflineRequest {
  id?: number;
  module: "INSPECT" | "QUOTATION" | "PICKING" | "RETURNS";
  endpoint: string;
  payload: any;
  timestamp: number;
  attempts: number;
}

class CobilOfflineDatabase extends Dexie {
  offlineQueue!: Table<OfflineRequest, number>;
  deadLetterQueue!: Table<OfflineRequest, number>; // 독약 메시지(Poison Message) 격리 보존용 DLQ 테이블

  constructor() {
    super("CobilOfflineDatabase");
    this.version(1).stores({
      offlineQueue: "++id, module, timestamp, attempts",
      deadLetterQueue: "++id, module, timestamp, attempts",
    });
  }
}

export const offlineDb = new CobilOfflineDatabase();

// Dexie 스키마 업데이트 및 다중 브라우저 탭 동결(versionchange) 대응 강제 새로고침 리스너
if (typeof window !== "undefined") {
  offlineDb.on("versionchange", () => {
    offlineDb.close();
    console.warn("[SCM Offline DB] Database version change detected. Reloading current tab to apply upgrades.");
    window.location.reload();
  });
}
