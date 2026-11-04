// 고객 앱 MY-DB src/lib/noticePermission.ts 와 같은 값 — 바꾸면 양쪽 같이
export const RANK_PERMISSION_LEVELS: Record<string, number> = {
  대표: 99,
  이사: 9,
  지점장: 8,
  부장: 7,
  팀장: 6,
  차장: 5,
  과장: 4,
  대리: 3,
  주임: 2,
  사원: 1,
};

export const ALLOWED_PLAN_TYPES = [
  'FREE',
  'PERSONAL',
  'TRIAL',
  'CUSTOM_MODULES',
  'COMPANY_5',
  'COMPANY_10',
  'COMPANY_15',
  'COMPANY_UNLIMITED',
] as const;

export type AllowedPlanType = (typeof ALLOWED_PLAN_TYPES)[number];
