/**
 * EDI Partner Status Transition Engine
 * Pure function: No DB, no environment variables, no non-deterministic clocks.
 */

export type EdiPartnerStatus = 'SETUP' | 'TEST' | 'LIVE' | 'PAUSED';
export type PartnerAction = 'TO_TEST' | 'GO_LIVE' | 'PAUSE' | 'RESUME';

export interface PartnerStatusContext {
  transport: 'PORTAL' | 'SFTP' | 'VAN';
  setup_fee?: {
    state?: 'UNBILLED' | 'BILLED' | 'PAID';
  } | null;
  last_test?: {
    ok?: boolean;
    at?: unknown;
    code?: string;
  } | null;
  van?: {
    provider?: string;
  } | null;
}

export type PartnerStatusErrorCode =
  | 'INVALID_TRANSITION'
  | 'TEST_REQUIRED'
  | 'SETUP_FEE_UNPAID'
  | 'VAN_NOT_CONNECTED';

export class PartnerStatusTransitionError extends Error {
  readonly code: PartnerStatusErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(code: PartnerStatusErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'PartnerStatusTransitionError';
    this.code = code;
    this.details = details;
  }
}

// Exactly 6 allowed transitions across all status x action pairs
const ALLOWED_TARGET_MAP: Record<EdiPartnerStatus, Partial<Record<PartnerAction, EdiPartnerStatus>>> = {
  SETUP: {
    TO_TEST: 'TEST',
  },
  TEST: {
    GO_LIVE: 'LIVE',
  },
  LIVE: {
    PAUSE: 'PAUSED',
    TO_TEST: 'TEST',
  },
  PAUSED: {
    RESUME: 'LIVE',
    TO_TEST: 'TEST',
  },
};

export function nextPartnerStatus(
  currentOrPartner: EdiPartnerStatus | ({ status: EdiPartnerStatus } & PartnerStatusContext),
  action: PartnerAction,
  ctx?: PartnerStatusContext
): EdiPartnerStatus {
  const current: EdiPartnerStatus =
    typeof currentOrPartner === 'string' ? currentOrPartner : currentOrPartner.status;
  const context: PartnerStatusContext =
    typeof currentOrPartner === 'string' ? (ctx ?? { transport: 'PORTAL' }) : currentOrPartner;

  const target = ALLOWED_TARGET_MAP[current]?.[action];
  if (!target) {
    throw new PartnerStatusTransitionError(
      'INVALID_TRANSITION',
      `상태 전이가 허용되지 않습니다: ${current} -> (${action})`,
      { from: current, action }
    );
  }

  // 1. Entering TEST requires connection test unless transport is PORTAL
  if (target === 'TEST') {
    if (context.transport !== 'PORTAL' && !context.last_test?.ok) {
      throw new PartnerStatusTransitionError(
        'TEST_REQUIRED',
        'SFTP/VAN 연동은 접속 시험 성공 기록이 필요합니다.'
      );
    }
  }

  // 2. Entering LIVE requires setup fee paid and real VAN
  if (target === 'LIVE') {
    if (context.setup_fee?.state !== 'PAID') {
      throw new PartnerStatusTransitionError(
        'SETUP_FEE_UNPAID',
        '구축비 납부(PAID) 상태여야 운영 환경으로 전환할 수 있습니다.'
      );
    }
    if (context.transport === 'VAN' && context.van?.provider === 'MOCK') {
      throw new PartnerStatusTransitionError(
        'VAN_NOT_CONNECTED',
        '목(MOCK) VAN 어댑터로는 운영 환경으로 전환할 수 없습니다.'
      );
    }
  }

  return target;
}
