import crypto from 'crypto';

export function canonicalizeJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map(canonicalizeJson).join(',') + ']';
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  const entries = keys.map((k) => `${JSON.stringify(k)}:${canonicalizeJson(obj[k])}`);
  return '{' + entries.join(',') + '}';
}

/**
 * 결재 문서 내용 무결성 해시 계산 함수 (SHA-256)
 * - 기존 레거시 문서: { acted_at, status, uid } 바이트 완벽 불변 보장 (REVIEW #8)
 * - 병렬 합의 문서: mode, approvers[{acted_at, status, uid}](uid 정렬) 조건부 포함
 */
export function computeApprovalContentHash(doc: unknown): string {
  if (!doc || typeof doc !== 'object') {
    return '';
  }

  const d = doc as Record<string, unknown>;
  const rawLine = Array.isArray(d.approval_line) ? d.approval_line : [];
  const normalizedLine = rawLine.map((stepItem: unknown) => {
    const step = (stepItem && typeof stepItem === 'object') ? (stepItem as Record<string, unknown>) : {};
    const base: Record<string, unknown> = {
      acted_at: String(step.actedAt || step.approved_at || step.acted_at || ''),
      status: String(step.status || ''),
      uid: String(step.uid || step.approverUid || ''),
    };

    if (Array.isArray(step.approvers) && step.approvers.length >= 2) {
      base.mode = String(step.mode || 'ALL');
      base.approvers = step.approvers.map((aItem: unknown) => {
        const a = (aItem && typeof aItem === 'object') ? (aItem as Record<string, unknown>) : {};
        return {
          acted_at: String(a.actedAt || a.approved_at || a.acted_at || ''),
          status: String(a.status || ''),
          uid: String(a.uid || a.approverUid || ''),
        };
      }).sort((x, y) => (x.uid < y.uid ? -1 : x.uid > y.uid ? 1 : 0));

      if (step.decision_kind) {
        base.decision_kind = String(step.decision_kind);
      }
      if (step.decision_actor_uid) {
        base.decision_actor_uid = String(step.decision_actor_uid);
      }
    }

    return base;
  });

  const amountVal =
    d.amount !== undefined && d.amount !== null
      ? Number(d.amount)
      : d.total_amount !== undefined && d.total_amount !== null
      ? Number(d.total_amount)
      : null;

  const normalizedPayload = {
    amount: amountVal,
    approval_line: normalizedLine,
    content: String(d.content || ''),
    doc_type: String(d.doc_type || d.type || ''),
    requester_uid: String(d.requester_uid || d.uid || ''),
    title: String(d.title || ''),
  };

  const canonical = canonicalizeJson(normalizedPayload);
  return crypto.createHash('sha256').update(canonical).digest('hex');
}
