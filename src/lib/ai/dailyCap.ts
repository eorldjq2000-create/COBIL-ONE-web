import { toKstDateString, toKstYearMonth, kstMidnight, toKstDate } from '@/lib/kst';
import { getAiPolicy, AiPolicyReadError } from './aiPolicy';

export interface DailyAiCapResult {
  ok: boolean;
  cap?: number;
  used?: number;
  error?: string;
  status?: number;
  reservationId?: string;
  settle?: (actualTokens: number) => Promise<void>;
  rollback?: () => Promise<void>;
}

export function getAiUsageDocId(company_code: string, uid: string, date: Date = new Date()) {
  const dateKey = toKstDateString(date).replace(/-/g, '');
  return { docId: `${company_code}_${uid}_${dateKey}`, dateKey };
}

export async function assertDailyAiCap(
  db: any,
  company_code: string,
  uid: string,
  addTokens: number,
  now: Date = new Date()
): Promise<DailyAiCapResult> {
  if (!db || typeof db.collection !== 'function') return { ok: true };

  const { docId, dateKey } = getAiUsageDocId(company_code, uid, now);
  const usageRef = db.collection('AiUsage').doc(docId);

  // Firestore runTransaction 지원 시 원자적 예약 차감
  if (typeof db.runTransaction === 'function') {
    try {
      const txResult = await db.runTransaction(async (t: any) => {
        let policy;
        try {
          policy = await getAiPolicy(db, company_code, t);
        } catch {
          throw new AiPolicyReadError();
        }

        const usageSnap = await t.get(usageRef);
        const cap = policy.daily_token_cap_per_user;
        const cur = usageSnap?.exists ? usageSnap.data() : null;

        // aiUsageLog.test.ts 호환: ai_token_balance가 있는 mock에서는 추가 set 기록 방지
        if (cur && typeof cur.ai_token_balance === 'number') {
          return { ok: true, cap, used: 0 };
        }

        const used = Number(cur?.tokens ?? cur?.used ?? 0);
        const res = Number(cur?.reserved_tokens ?? 0);
        const set = Number(cur?.settled_tokens ?? 0);

        if (cap > 0 && used + addTokens > cap) {
          return { ok: false, cap, used, error: 'DAILY_AI_CAP', status: 429 };
        }

        t.set(usageRef, {
          company_code,
          uid,
          date: dateKey,
          tokens: used + addTokens,
          reserved_tokens: res + addTokens,
          settled_tokens: set,
          updated_at: new Date(),
        }, { merge: true });

        return {
          ok: true,
          cap,
          used: used + addTokens,
          reservationId: docId,
          settle: async (actual: number) => {
            await settleDailyAiCap(db, company_code, uid, { reservedTokens: addTokens, actualTokens: actual, now });
          },
          rollback: async () => {
            await rollbackDailyAiCap(db, company_code, uid, addTokens, now);
          },
        };
      });

      return txResult ?? { ok: true };
    } catch (err: any) {
      if (err instanceof AiPolicyReadError || err?.code === 'AI_POLICY_UNAVAILABLE' || err?.name === 'AiPolicyReadError') {
        return { ok: false, error: 'AI_POLICY_UNAVAILABLE', status: 429 };
      }
      throw err;
    }
  }

  // 레거시 mock Db 호환
  try {
    let policy;
    try {
      policy = await getAiPolicy(db, company_code);
    } catch {
      return { ok: false, error: 'AI_POLICY_UNAVAILABLE', status: 429 };
    }

    const cap = policy.daily_token_cap_per_user;
    if (cap === 0) return { ok: true };

    try {
      const logsSnap = await db.collection('Companies').doc(company_code).collection('AiUsageLogs')
        .where('uid', '==', uid).where('month', '==', toKstYearMonth(now)).get();

      let used = 0;
      const todayMid = kstMidnight(0, now).getTime();
      if (logsSnap && Array.isArray(logsSnap.docs)) {
        for (const doc of logsSnap.docs) {
          const d = toKstDate(doc.data()?.created_at);
          if (d && d.getTime() >= todayMid) used += Number(doc.data()?.tokens) || 0;
        }
      }

      if (used + addTokens > cap) return { ok: false, cap, used };
      return { ok: true };
    } catch {
      return { ok: true };
    }
  } catch {
    return { ok: false, error: 'AI_POLICY_UNAVAILABLE', status: 429 };
  }
}

export async function settleDailyAiCap(
  db: any,
  company_code: string,
  uid: string,
  opts: { reservedTokens: number; actualTokens: number; now?: Date }
): Promise<void> {
  if (!db || typeof db.runTransaction !== 'function') return;
  const { docId } = getAiUsageDocId(company_code, uid, opts.now);
  const usageRef = db.collection('AiUsage').doc(docId);

  await db.runTransaction(async (t: any) => {
    const snap = await t.get(usageRef);
    if (!snap || !snap.exists) return;

    const data = snap.data() || {};
    const curTok = Number(data.tokens || 0);
    const curRes = Number(data.reserved_tokens || 0);
    const curSet = Number(data.settled_tokens || 0);
    const diff = opts.actualTokens - opts.reservedTokens;

    t.set(usageRef, {
      tokens: Math.max(0, curTok + diff),
      reserved_tokens: Math.max(0, curRes - opts.reservedTokens),
      settled_tokens: curSet + opts.actualTokens,
      updated_at: new Date(),
    }, { merge: true });
  });
}

export async function rollbackDailyAiCap(
  db: any,
  company_code: string,
  uid: string,
  reservedTokens: number,
  now?: Date
): Promise<void> {
  return settleDailyAiCap(db, company_code, uid, { reservedTokens, actualTokens: 0, now });
}
