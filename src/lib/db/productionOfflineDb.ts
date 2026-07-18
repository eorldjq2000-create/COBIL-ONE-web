// src/lib/db/productionOfflineDb.ts
import Database from 'better-sqlite3'
import path from 'path'

// 보안 선언: SQLite 네이티브 바인딩 의존성. Next.config.ts의 serverExternalPackages 격리 준수.
// 에지 게이트웨이 정전 대비 완결성 무결성 트랜잭션 락인(Redis 배제).

let dbInstance: any = null

export function getOfflineDb() {
  if (typeof window !== "undefined") {
    throw new Error("SQLite cannot be accessed in the browser context.")
  }

  if (!dbInstance) {
    const dbPath = path.join(process.cwd(), 'offline_buffer.db')
    dbInstance = new Database(dbPath, { verbose: console.log })
    
    // 테이블 스키마 초기화
    dbInstance.exec(`
      CREATE TABLE IF NOT EXISTS edge_shots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        equipment_id TEXT NOT NULL,
        shots INTEGER NOT NULL,
        edge_recorded_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `)

    dbInstance.exec(`
      CREATE TABLE IF NOT EXISTS offline_wip (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id TEXT NOT NULL,
        process_id TEXT NOT NULL,
        status TEXT NOT NULL,
        edge_recorded_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `)
  }

  return dbInstance
}

export function logShotCount(equipmentId: string, shots: number) {
  const db = getOfflineDb()
  const stmt = db.prepare('INSERT INTO edge_shots (equipment_id, shots) VALUES (?, ?)')
  const result = stmt.run(equipmentId, shots)
  return result
}
