import crypto from 'crypto';

export function canonicalizeJson(value: any): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map(canonicalizeJson).join(',') + ']';
  }
  const keys = Object.keys(value).sort();
  const entries = keys.map((k) => `${JSON.stringify(k)}:${canonicalizeJson(value[k])}`);
  return '{' + entries.join(',') + '}';
}

/**
 * 결재 문서 내용 무결성 해시 계산 함수 (SHA-256)
 * - doc_type, title, content, amount, requester_uid, approval_line(uid, status, acted_at)
 * - 키 정렬 정규화 JSON 기반
 */
export function computeApprovalContentHash(doc: any): string {
  if (!doc || typeof doc !== 'object') {
    return '';
  }

  const rawLine = Array.isArray(doc.approval_line) ? doc.approval_line : [];
  const normalizedLine = rawLine.map((step: any) => ({
    acted_at: String(step.actedAt || step.approved_at || step.acted_at || ''),
    status: String(step.status || ''),
    uid: String(step.uid || step.approverUid || ''),
  }));

  const amountVal =
    doc.amount !== undefined && doc.amount !== null
      ? Number(doc.amount)
      : doc.total_amount !== undefined && doc.total_amount !== null
      ? Number(doc.total_amount)
      : null;

  const normalizedPayload = {
    amount: amountVal,
    approval_line: normalizedLine,
    content: String(doc.content || ''),
    doc_type: String(doc.doc_type || doc.type || ''),
    requester_uid: String(doc.requester_uid || doc.uid || ''),
    title: String(doc.title || ''),
  };

  const canonical = canonicalizeJson(normalizedPayload);
  return crypto.createHash('sha256').update(canonical).digest('hex');
}
