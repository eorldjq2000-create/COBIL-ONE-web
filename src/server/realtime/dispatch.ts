import { Pool } from 'pg';
import { getPool } from '../db/pool';
import { sendBroadcast, BroadcastMessage } from './broadcast';

export interface DispatchResult {
  claimed: number;
  published: number;
  failed: number;
}

interface RealtimeSignalRow {
  id: string;
  company_id: string;
  branch_id: string | null;
  resource_type: string;
  resource_id: string;
  change_kind: string;
  event_version: number;
  channel_version: number;
  claim_token: string;
  attempt_count: number;
  status: string;
}

/**
 * 실시간 변경 신호 디스패처
 * 전달 보장: 최소 1회(At-least-once).
 * 임대 만료·완료 전 장애 시 같은 신호가 다시 전송될 수 있으므로, 수신자는 event_version으로 중복을 무시해야 합니다.
 */
export async function dispatchRealtimeSignals(
  limit = 100,
  customPool?: Pool
): Promise<DispatchResult> {
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  // 설정 누락 시 신호를 소모(claim)하지 않고 사전 차단
  if (!supabaseUrl || !supabaseKey) {
    throw new Error('SUPABASE_NOT_CONFIGURED: SUPABASE_URL 및 SUPABASE_SERVICE_ROLE_KEY 설정이 필요합니다');
  }

  const pool = customPool || getPool();

  // ① 트랜잭션 1: 신호 선점 (claim) -> COMMIT
  let claimedSignals: RealtimeSignalRow[] = [];
  const client1 = await pool.connect();
  try {
    await client1.query('BEGIN');
    const claimRes = await client1.query<RealtimeSignalRow>(
      'SELECT * FROM app.claim_realtime_signals($1)',
      [limit]
    );
    claimedSignals = claimRes.rows;
    await client1.query('COMMIT');
  } catch (err) {
    await client1.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client1.release();
  }

  if (claimedSignals.length === 0) {
    return { claimed: 0, published: 0, failed: 0 };
  }

  // ② 트랜잭션 밖: 잡은 신호 전부를 한 번의 sendBroadcast 요청으로 전송
  const messages: BroadcastMessage[] = claimedSignals.map((s) => ({
    topic: `company:${s.company_id}`,
    event: 'change',
    payload: {
      resource_type: s.resource_type,
      resource_id: s.resource_id,
      change_kind: s.change_kind,
      event_version: Number(s.event_version),
      channel_version: Number(s.channel_version || 1),
    },
    private: true,
  }));

  const ok = await sendBroadcast(
    { url: supabaseUrl, serviceKey: supabaseKey },
    messages
  );

  // ③ 트랜잭션 2: 각 행 완료 처리 (complete)
  let published = 0;
  let failed = 0;
  const client2 = await pool.connect();
  try {
    await client2.query('BEGIN');
    for (const s of claimedSignals) {
      const compRes = await client2.query<{ complete_realtime_signal: boolean }>(
        'SELECT app.complete_realtime_signal($1, $2, $3)',
        [s.id, s.claim_token, ok]
      );
      const isCompleted = compRes.rows[0]?.complete_realtime_signal;
      if (isCompleted) {
        if (ok) {
          published++;
        } else {
          failed++;
        }
      }
    }
    await client2.query('COMMIT');
  } catch (err) {
    await client2.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client2.release();
  }

  return {
    claimed: claimedSignals.length,
    published,
    failed,
  };
}
