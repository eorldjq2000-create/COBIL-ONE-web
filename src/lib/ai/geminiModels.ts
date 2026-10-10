// 출처: 설치된 @ai-sdk/google 4.0.44 지원 목록 (2026-10-09)
export const GEMINI_FLASH = 'gemini-2.5-flash' as const;
export const GEMINI_PRO = 'gemini-2.5-pro' as const;

// 초기값 = GEMINI_FLASH, 바꾸면 평가셋 재실행 필수
export const GEMINI_TRADE_MODEL = GEMINI_FLASH;
