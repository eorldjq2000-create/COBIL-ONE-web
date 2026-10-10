export type SmsMode = 'off' | 'mock';

export interface SmsModeEnv {
  VERCEL_ENV?: string;
  NODE_ENV?: string;
  SMS_PROVIDER?: string;
}

/**
 * 환경 변수 기반 SMS 모드 결정
 * - SMS_PROVIDER === 'off' -> 'off'
 * - VERCEL_ENV in ['preview', 'development'] -> 'mock'
 * - VERCEL_ENV 없음/빈 문자열 & NODE_ENV in ['development', 'test'] -> 'mock'
 * - 그 외 (production, 미인식 값 등) -> 'off'
 */
export function smsModeFromEnv(env: SmsModeEnv): SmsMode {
  if (env.SMS_PROVIDER === 'off') {
    return 'off';
  }

  const vercelEnv = env.VERCEL_ENV;
  if (vercelEnv === 'preview' || vercelEnv === 'development') {
    return 'mock';
  }

  if (!vercelEnv) {
    const nodeEnv = env.NODE_ENV;
    if (nodeEnv === 'development' || nodeEnv === 'test') {
      return 'mock';
    }
  }

  return 'off';
}
