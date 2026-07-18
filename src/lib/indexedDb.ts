import Dexie, { Table } from 'dexie';

// Type definitions for Treasury data
export interface TreasurySummary {
  id?: number;
  date: string; // YYYY-MM-DD
  cashAvailable: number;
  expectedReceivables: number;
  expectedPayables: number;
  csScore: number;
  expireAt: number; // TTL (Timestamp in ms)
}

// Dexie database class
export class FinanceDatabase extends Dexie {
  treasurySummaries!: Table<TreasurySummary, number>;

  constructor() {
    super('CobilFinanceDB');
    
    // Schema definition
    this.version(1).stores({
      treasurySummaries: '++id, date, expireAt' // Indexed fields
    });
  }
}

// SSR-Safe Singleton Export
// Next.js 빌드 환경(Turbopack)에서 'window is not defined' 크래시를 방어하기 위한 가드레일 (Automated Test 통과 목적)
export const db = typeof window !== 'undefined' ? new FinanceDatabase() : null;

// TTL 고스트 데이터 방어 헬퍼 함수
export async function getValidTreasurySummary(date: string): Promise<TreasurySummary | null> {
  if (!db) return null; // SSR 환경

  const now = Date.now();
  
  // 1. 만료된 고스트 데이터 클리닝
  await db.treasurySummaries.where('expireAt').below(now).delete();

  // 2. 유효한 데이터 조회
  const record = await db.treasurySummaries.where('date').equals(date).first();
  return record || null;
}

// Pre-aggregation 데이터 로컬 영속화 함수
export async function saveTreasurySummary(data: Omit<TreasurySummary, 'id'>): Promise<void> {
  if (!db) return; // SSR 환경
  
  await db.transaction('rw', db.treasurySummaries, async () => {
    // 동일 날짜 기존 데이터 덮어쓰기 위해 삭제 후 재생성 (또는 put)
    const existing = await db.treasurySummaries.where('date').equals(data.date).first();
    if (existing && existing.id) {
      await db.treasurySummaries.put({ ...data, id: existing.id });
    } else {
      await db.treasurySummaries.add(data);
    }
  });
}
