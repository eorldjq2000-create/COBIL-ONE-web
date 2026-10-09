import { z } from 'zod';
import type { FilingAgency, FilingKind } from './forms/types';
import { isCompanyWide, allowedBranchUids, normalizeBranchValue } from '@/lib/branch/branchScope';

export const VALID_KIND_AGENCY_PAIRS: Record<FilingKind, readonly FilingAgency[]> = {
  ACQ: ['COMWEL', 'NPS', 'NHIS'],
  LOSE: ['COMWEL', 'NPS', 'NHIS'],
  WAGE_TOTAL: ['COMWEL'],
  DAILY_WORK: ['COMWEL'],
  WITHHOLDING_STATEMENT: ['NTS'],
};

export interface BatchActor {
  uid: string;
  company_code: string;
  userData: unknown;
}

export interface CreateBatchResult {
  status: number;
  data?: unknown;
  error?: string;
  code?: string;
  batch_id?: string;
}

export interface BatchLine {
  uid: string;
  employee_name: string;
  event_id?: string;
  supplement: Record<string, unknown>;
  excluded: boolean;
}

export interface BatchInput {
  kind: FilingKind;
  agency: FilingAgency;
  period?: string | null;
  event_ids?: string[];
  uids?: string[];
  correction_of_batch_id?: string | null;
}

export type ParseBatchInputResult =
  | { success: true; data: BatchInput }
  | { success: false; error: string; code: string };

const RawBatchInputSchema = z
  .object({
    kind: z.enum(['ACQ', 'LOSE', 'WAGE_TOTAL', 'DAILY_WORK', 'WITHHOLDING_STATEMENT']),
    agency: z.enum(['COMWEL', 'NPS', 'NHIS', 'NTS']),
    period: z.string().optional().nullable(),
    event_ids: z.array(z.string().min(1)).optional(),
    uids: z.array(z.string().min(1)).optional(),
    correction_of_batch_id: z.string().min(1).optional().nullable(),
  })
  .strict();

export function parseBatchInput(raw: unknown): ParseBatchInputResult {
  if (!raw || typeof raw !== 'object') {
    return { success: false, error: '요청 본문이 올바른 객체가 아닙니다.', code: 'INVALID_INPUT' };
  }

  // D20: company_kind 키가 본문에 있으면 누구든 400
  if ('company_kind' in raw) {
    return {
      success: false,
      error: 'company_kind는 서버에서 자동 판정되므로 본문에 포함할 수 없습니다.',
      code: 'FORBIDDEN_INPUT',
    };
  }

  const parsed = RawBatchInputSchema.safeParse(raw);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      success: false,
      error: firstIssue ? `${firstIssue.path.join('.')}: ${firstIssue.message}` : '입력 형식 오류',
      code: 'INVALID_INPUT',
    };
  }

  const data = parsed.data as BatchInput;
  const { kind, agency, period, event_ids, uids } = data;

  const allowedAgencies = VALID_KIND_AGENCY_PAIRS[kind];
  if (!allowedAgencies || !allowedAgencies.includes(agency)) {
    return {
      success: false,
      error: `${kind} 신고는 ${allowedAgencies?.join(', ') || '없음'} 기관에만 신청 가능합니다.`,
      code: 'INVALID_AGENCY_KIND_COMBINATION',
    };
  }

  if (kind === 'ACQ' || kind === 'LOSE') {
    if (period && period.trim() !== '') {
      return { success: false, error: '취득·상실 신고에는 period를 지정할 수 없습니다.', code: 'INVALID_PERIOD' };
    }
  } else if (kind === 'WAGE_TOTAL' || kind === 'WITHHOLDING_STATEMENT') {
    if (!period || !/^\d{4}$/.test(period.trim())) {
      return { success: false, error: '보수총액 및 지급명세서의 period는 YYYY 형식이어야 합니다.', code: 'INVALID_PERIOD' };
    }
  } else if (kind === 'DAILY_WORK') {
    if (!period || !/^\d{4}-(0[1-9]|1[0-2])$/.test(period.trim())) {
      return { success: false, error: '근로내용확인(일용)의 period는 YYYY-MM(01~12월) 형식이어야 합니다.', code: 'INVALID_PERIOD' };
    }
  }

  if (kind === 'ACQ' || kind === 'LOSE') {
    if (uids && uids.length > 0) {
      return { success: false, error: '취득·상실 신고에는 uids를 포함할 수 없습니다.', code: 'INVALID_TARGETS' };
    }
    if (!event_ids || event_ids.length === 0) {
      return { success: false, error: '신고 대상 이벤트가 없습니다.', code: 'NO_TARGETS' };
    }
    if (event_ids.length > 450) {
      return { success: false, error: '신고 대상은 최대 450건까지 가능합니다.', code: 'TOO_MANY_LINES' };
    }
    if (new Set(event_ids).size !== event_ids.length) {
      return { success: false, error: '이벤트 목록에 중복된 ID가 포함되어 있습니다.', code: 'DUPLICATE_TARGET' };
    }
  } else {
    if (event_ids && event_ids.length > 0) {
      return { success: false, error: '보수총액·일용·지급명세서 신고에는 event_ids를 포함할 수 없습니다.', code: 'INVALID_TARGETS' };
    }
    if (!uids || uids.length === 0) {
      return { success: false, error: '신고 대상 직원이 없습니다.', code: 'NO_TARGETS' };
    }
    if (uids.length > 450) {
      return { success: false, error: '신고 대상은 최대 450명까지 가능합니다.', code: 'TOO_MANY_LINES' };
    }
    if (new Set(uids).size !== uids.length) {
      return { success: false, error: '직원 목록에 중복된 uid가 포함되어 있습니다.', code: 'DUPLICATE_TARGET' };
    }
  }

  return { success: true, data };
}

export function validateProfileHasRequired(profileData: unknown): boolean {
  if (!profileData || typeof profileData !== 'object') return false;
  const p = profileData as Record<string, unknown>;
  const regNo = typeof p.business_reg_no === 'string' ? p.business_reg_no.trim() : '';
  const siteNo = typeof p.insurance_site_no === 'string' ? p.insurance_site_no.trim() : '';
  const empName = typeof p.employer_name === 'string' ? p.employer_name.trim() : '';
  return Boolean(regNo && siteNo && empName);
}

export function isAllInAllowedBranch(
  snaps: Array<{ data: () => Record<string, unknown> | undefined }>,
  userData: unknown,
  branchSwitchOn: boolean
): boolean {
  if (!branchSwitchOn || isCompanyWide(userData as never)) return true;
  const allowed = allowedBranchUids(userData as never);
  for (const s of snaps) {
    const b = normalizeBranchValue(s.data()?.branch_uid);
    if (!b || !allowed.includes(b)) return false;
  }
  return true;
}
