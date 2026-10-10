import { finalizeBox } from './parcelIssueFinalize';
import { logWORMEvent } from '@/lib/audit/wormLogger';
import type { IssueState } from './parcelIssueTransitions';

export interface MarkFailedActor {
  uid: string;
  company_code: string;
  userData?: {
    role?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface MarkFailedTarget {
  cc: string;
  issueId: string;
  reason: string;
  nowMs: number;
}

export interface MarkFailedResult {
  status: number;
  body: {
    state?: IssueState;
    code?: string;
    error?: string;
  };
}

export async function markIssueFailed(
  db: any,
  actor: MarkFailedActor,
  target: MarkFailedTarget
): Promise<MarkFailedResult> {
  const { cc, issueId, reason, nowMs } = target;

  const role = actor.userData?.role;
  if (role !== 'master' && role !== 'admin') {
    return {
      status: 403,
      body: { error: '관리자 권한이 필요합니다.', code: 'PARCEL_FORBIDDEN' },
    };
  }

  const trimmedReason = reason ? reason.trim() : '';
  if (trimmedReason.length < 5 || trimmedReason.length > 200) {
    return {
      status: 400,
      body: { error: '사유는 앞뒤 공백 제거 후 5자 이상 200자 이하여야 합니다.', code: 'INVALID_INPUT' },
    };
  }

  const issueRef = db.collection('Companies').doc(cc).collection('WaybillIssues').doc(issueId);
  const issueSnap = await issueRef.get();
  if (!issueSnap.exists) {
    return {
      status: 404,
      body: { error: '발행 건을 찾을 수 없습니다.', code: 'ISSUE_NOT_FOUND' },
    };
  }
  const issue = issueSnap.data();

  if (issue.state === 'FAILED') {
    return {
      status: 200,
      body: { state: 'FAILED', ...(issue.error_code ? { code: issue.error_code } : {}) },
    };
  }

  if (issue.state !== 'UNKNOWN') {
    return {
      status: 409,
      body: { error: '실패 처리할 수 없는 상태입니다.', code: 'INVALID_STATUS', state: issue.state },
    };
  }

  const fin = await finalizeBox(db, actor, {
    cc,
    issueId,
    from: ['UNKNOWN'],
    transitionActor: 'MARK_FAILED',
    result: {
      ok: false,
      retryable: false,
      code: 'MARKED_FAILED',
      message: '관리자 실패 처리',
    },
    failedExtra: {
      was_unknown: true,
      relookup_at: nowMs + 3600000,
      failed_reason: reason,
      failed_by: actor.uid,
    },
    nowMs,
  });

  if (fin.state === 'FAILED' && issue.state === 'UNKNOWN') {
    try {
      await logWORMEvent({
        company_code: cc,
        operator_uid: actor.uid,
        actionType: 'PARCEL_ISSUE_MARK_FAILED' as any,
        targetModule: 'parcel',
        targetId: issueId,
        reason,
      });
    } catch {
      console.error('[parcel] mark-failed audit failed', issueId);
    }
  }

  return {
    status: 200,
    body: {
      state: fin.state,
      ...(fin.error_code ? { code: fin.error_code } : {}),
    },
  };
}
