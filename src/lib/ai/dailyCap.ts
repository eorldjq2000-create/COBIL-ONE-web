import { toKstYearMonth, kstMidnight, toKstDate } from '@/lib/kst';

export interface DailyAiCapResult {
  ok: boolean;
  cap?: number;
  used?: number;
}

/**
 * 사원 1인당 일일 AI 토큰 사용 한도 검사
 * - 한도: Companies/{cc}/Settings/ai_policy.daily_token_cap_per_user (기본값 1,000, 0 = 무제한, 음수 = 1,000)
 * - 사용량: Companies/{cc}/AiUsageLogs (month == 이번달, uid == uid) 중 오늘(KST 00:00 이후) 토큰 합
 * - 쿼리 실패 시 ok: true (서비스 중단 방지 Fail-Open)
 */
export async function assertDailyAiCap(
  db: any,
  company_code: string,
  uid: string,
  addTokens: number
): Promise<DailyAiCapResult> {
  try {
    let cap = 1000;

    const policySnap = await db
      .collection('Companies')
      .doc(company_code)
      .collection('Settings')
      .doc('ai_policy')
      .get();

    if (policySnap && policySnap.exists) {
      const policyData = policySnap.data();
      const rawCap = policyData?.daily_token_cap_per_user;
      if (typeof rawCap === 'number' && !isNaN(rawCap)) {
        cap = rawCap < 0 ? 1000 : rawCap;
      }
    }

    // 0이면 무제한(즉시 통과)
    if (cap === 0) {
      return { ok: true };
    }

    const currentMonth = toKstYearMonth();
    const logsSnap = await db
      .collection('Companies')
      .doc(company_code)
      .collection('AiUsageLogs')
      .where('uid', '==', uid)
      .where('month', '==', currentMonth)
      .get();

    // ponytail: 하루 사용 문서 수가 많아지면 일별 집계 문서로
    let used = 0;
    const todayMidnightMs = kstMidnight(0).getTime();

    for (const doc of logsSnap.docs) {
      const logData = doc.data();
      const created_at = toKstDate(logData?.created_at);
      if (created_at && created_at.getTime() >= todayMidnightMs) {
        used += Number(logData?.tokens) || 0;
      }
    }

    if (used + addTokens > cap) {
      return { ok: false, cap, used };
    }

    return { ok: true };
  } catch (err) {
    console.error('[dailyCap] Failed to assert daily AI cap:', err);
    return { ok: true };
  }
}
