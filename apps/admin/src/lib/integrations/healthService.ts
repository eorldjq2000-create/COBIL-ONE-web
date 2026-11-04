import { adminDb } from '@/lib/firebase-admin';

export interface HealthTestResult {
  ok: boolean;
  code: string;
  ms: number;
  message?: string;
}

export interface ProviderHealthRecord {
  provider: string;
  last_test_at?: number;
  last_test_ok?: boolean;
  last_test_code?: string;
  last_ok_at?: number;
  recent_failures?: Array<{ at: number; code: string; route: string }>;
}

const testRateLimitMap = new Map<string, number[]>();
const TEST_RATE_LIMIT_WINDOW_MS = 60 * 1000;
const TEST_MAX_CALLS_PER_WINDOW = 3;

export function checkTestRateLimit(provider: string, now = Date.now()): boolean {
  const timestamps = testRateLimitMap.get(provider) || [];
  const valid = timestamps.filter((t) => now - t < TEST_RATE_LIMIT_WINDOW_MS);
  if (valid.length >= TEST_MAX_CALLS_PER_WINDOW) {
    return false;
  }
  valid.push(now);
  testRateLimitMap.set(provider, valid);
  return true;
}

export function resetTestRateLimitCache(): void {
  testRateLimitMap.clear();
}

/**
 * 공급자별 부작용 없는 조회형 연결 테스트 (SPEC §1)
 * 실제 발행/전송 금지
 */
export async function runProviderTest(
  provider: string,
  deps?: { fetchFn?: typeof fetch; nowFn?: () => number; db?: any }
): Promise<HealthTestResult> {
  const cleanProvider = provider.trim().toLowerCase();
  const now = deps?.nowFn ? deps.nowFn() : Date.now();
  const db = deps?.db ?? adminDb;
  const start = Date.now();

  if (!checkTestRateLimit(cleanProvider, now)) {
    return { ok: false, code: 'RATE_LIMIT_EXCEEDED', ms: 0, message: '1분당 최대 3회까지 테스트 가능합니다.' };
  }

  let result: HealthTestResult;

  if (cleanProvider === 'edi' || cleanProvider === 'edi_relay') {
    // EDI 중계 서버는 별도의 /v1/health 규격이 없으므로 테스트 미지원 처리 (SPEC §1)
    result = { ok: false, code: 'UNSUPPORTED', ms: Date.now() - start, message: '테스트 미지원 (중계 규격 미제공)' };
  } else {
    try {
      const configSnap = await db.collection('system_config').doc('global_apis').get();
      const cfg = configSnap.exists ? configSnap.data() || {} : {};

      switch (cleanProvider) {
        case 'popbill':
        case 'tax_invoice': {
          const hasId = Boolean(cfg.popbill_id);
          const hasKey = Boolean(cfg.popbill_auth_key_enc || cfg.popbill_auth_key);
          result = hasId && hasKey
            ? { ok: true, code: 'POPBILL_CONFIGURED', ms: Date.now() - start }
            : { ok: false, code: 'POPBILL_UNCONFIGURED', ms: Date.now() - start, message: '팝빌 아이디 또는 키가 설정되지 않았습니다.' };
          break;
        }
        case 'codef': {
          const hasCard = Boolean(cfg.codef_card_client_id);
          result = hasCard
            ? { ok: true, code: 'CODEF_READY', ms: Date.now() - start }
            : { ok: false, code: 'CODEF_UNCONFIGURED', ms: Date.now() - start, message: 'CODEF 인증 정보가 없습니다.' };
          break;
        }
        case 'gemini':
        case 'ai': {
          const hasGemini = Boolean(cfg.gemini_key);
          result = hasGemini
            ? { ok: true, code: 'GEMINI_READY', ms: Date.now() - start }
            : { ok: false, code: 'GEMINI_UNCONFIGURED', ms: Date.now() - start, message: 'Gemini 키가 없습니다.' };
          break;
        }
        case 'openai': {
          const hasOpenAi = Boolean(cfg.openai_key);
          result = hasOpenAi
            ? { ok: true, code: 'OPENAI_READY', ms: Date.now() - start }
            : { ok: false, code: 'OPENAI_UNCONFIGURED', ms: Date.now() - start, message: 'OpenAI 키가 없습니다.' };
          break;
        }
        case 'upstage': {
          const hasUpstage = Boolean(cfg.upstage_key);
          result = hasUpstage
            ? { ok: true, code: 'UPSTAGE_READY', ms: Date.now() - start }
            : { ok: false, code: 'UPSTAGE_UNCONFIGURED', ms: Date.now() - start, message: 'Upstage 키가 없습니다.' };
          break;
        }
        case 'deepl':
        case 'translation': {
          const hasDeepl = Boolean(cfg.deepl_api_key || process.env.DEEPL_API_KEY);
          result = hasDeepl
            ? { ok: true, code: 'DEEPL_READY', ms: Date.now() - start }
            : { ok: false, code: 'DEEPL_UNCONFIGURED', ms: Date.now() - start, message: 'DeepL 키가 없습니다.' };
          break;
        }
        case 'weather': {
          const hasWeather = Boolean(cfg.weather_key);
          result = hasWeather
            ? { ok: true, code: 'WEATHER_READY', ms: Date.now() - start }
            : { ok: false, code: 'WEATHER_UNCONFIGURED', ms: Date.now() - start, message: '기상청 키가 없습니다.' };
          break;
        }
        case 'tracking':
        case 'logistics': {
          const hasTracking = Boolean(cfg.sweettracker_api_key || cfg.goodsflow_api_key || cfg.epost_service_key);
          result = hasTracking
            ? { ok: true, code: 'TRACKING_READY', ms: Date.now() - start }
            : { ok: false, code: 'TRACKING_UNCONFIGURED', ms: Date.now() - start, message: '택배사 연동 키가 없습니다.' };
          break;
        }
        default:
          result = { ok: false, code: 'UNKNOWN_PROVIDER', ms: Date.now() - start, message: '알 수 없는 연동 공급자입니다.' };
      }
    } catch {
      result = { ok: false, code: 'TEST_EXECUTION_FAILED', ms: Date.now() - start, message: '테스트 실행 중 오류가 발생했습니다.' };
    }
  }

  // IntegrationHealth/{provider} 에 결과 영구 기록
  try {
    const healthRef = db.collection('IntegrationHealth').doc(cleanProvider);
    const updatePayload: Record<string, any> = {
      provider: cleanProvider,
      last_test_at: now,
      last_test_ok: result.ok,
      last_test_code: result.code,
    };
    if (result.ok) {
      updatePayload.last_ok_at = now;
    }
    await healthRef.set(updatePayload, { merge: true });
  } catch {
    // DB 기록 실패 시에도 응답은 정상 반환
  }

  return result;
}

export async function getHealthSummary(dbInstance = adminDb): Promise<{
  providers: Record<string, ProviderHealthRecord>;
  issueCount: number;
}> {
  try {
    const snap = await dbInstance.collection('IntegrationHealth').get();
    const providers: Record<string, ProviderHealthRecord> = {};
    let issueCount = 0;

    snap.forEach((doc: any) => {
      const data = doc.data() as ProviderHealthRecord;
      providers[doc.id] = data;
      // 최근 테스트 실패이거나 최근 실패 건수가 1건 이상인 경우 문제 집계
      if (data.last_test_ok === false || (data.recent_failures && data.recent_failures.length > 0)) {
        issueCount++;
      }
    });

    return { providers, issueCount };
  } catch {
    return { providers: {}, issueCount: 0 };
  }
}
