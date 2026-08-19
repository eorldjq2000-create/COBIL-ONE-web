export interface EnvValidationResult {
  valid: boolean;
  missingVars: string[];
  warnings: string[];
}

/**
 * Next.js 서버 및 런타임 환경변수 무결성 검증 엔진 (NIST 12-Factor App)
 */
export function validateEnvironment(): EnvValidationResult {
  const requiredServerVars = [
    'FIREBASE_PROJECT_ID',
    'NEXT_PUBLIC_FIREBASE_PROJECT_ID',
  ];

  const optionalRecommendedVars = [
    'VAT_ENCRYPTION_SECRET',
    'PORTONE_API_SECRET',
    'CRON_SECRET',
  ];

  const missingVars: string[] = [];
  const warnings: string[] = [];

  for (const varName of requiredServerVars) {
    if (!process.env[varName]) {
      // 빌드 타임에는 더미로 통과 가능하도록 경고 또는 에러 처리
      missingVars.push(varName);
    }
  }

  for (const varName of optionalRecommendedVars) {
    if (!process.env[varName]) {
      warnings.push(`선택적 환경변수 '${varName}' 미설정 (기본값 또는 제한 모드로 작동)`);
    }
  }

  return {
    valid: missingVars.length === 0,
    missingVars,
    warnings,
  };
}
