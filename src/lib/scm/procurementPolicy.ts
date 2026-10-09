export type SqmPoPolicy = 'WARN' | 'APPROVAL' | 'BLOCK';

export const DEFAULT_SQM_PO_POLICY: SqmPoPolicy = 'APPROVAL';

export function isValidSqmPoPolicy(val: unknown): val is SqmPoPolicy {
  return val === 'WARN' || val === 'APPROVAL' || val === 'BLOCK';
}

export async function getSqmPoPolicy(db: any, cc: string): Promise<SqmPoPolicy> {
  if (!db || !cc) {
    return DEFAULT_SQM_PO_POLICY;
  }
  try {
    const snap = await db.collection('Companies').doc(cc).collection('config').doc('procurement').get();
    if (!snap || !snap.exists) {
      return DEFAULT_SQM_PO_POLICY;
    }
    const data = typeof snap.data === 'function' ? snap.data() : (snap as any).data;
    const policy = data?.sqm_po_policy;
    if (isValidSqmPoPolicy(policy)) {
      return policy;
    }
    return DEFAULT_SQM_PO_POLICY;
  } catch (err) {
    console.error('Failed to get procurement policy:', err);
    return DEFAULT_SQM_PO_POLICY;
  }
}

export interface DecideSqmGuardParams {
  policy: SqmPoPolicy;
  poBlocked?: boolean;
  orderBlockRecommended?: boolean;
  blockReason?: string | null;
}

export interface DecideSqmGuardResult {
  action: 'BLOCK' | 'FLAG' | 'NONE';
  reason: string | null;
}

export function decideSqmGuard(params: DecideSqmGuardParams): DecideSqmGuardResult {
  const { poBlocked, orderBlockRecommended, blockReason } = params;
  const policy: SqmPoPolicy = isValidSqmPoPolicy(params.policy) ? params.policy : DEFAULT_SQM_PO_POLICY;

  if (poBlocked) {
    return {
      action: 'BLOCK',
      reason: blockReason || '발주 차단 지정 공급사',
    };
  }

  if (orderBlockRecommended) {
    const reason = blockReason || '품질 기준 미달 공급사';
    if (policy === 'BLOCK') {
      return {
        action: 'BLOCK',
        reason,
      };
    }
    return {
      action: 'FLAG',
      reason,
    };
  }

  return {
    action: 'NONE',
    reason: null,
  };
}
