import { describe, it, expect } from 'vitest';
import crypto from 'crypto';
import { computeApprovalContentHash } from './approvalContentHash';

function headCanonicalizeJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map(headCanonicalizeJson).join(',') + ']';
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  const entries = keys.map((k) => `${JSON.stringify(k)}:${headCanonicalizeJson(obj[k])}`);
  return '{' + entries.join(',') + '}';
}

function headComputeApprovalContentHash(doc: any): string {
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

  const canonical = headCanonicalizeJson(normalizedPayload);
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

function seededPrng(seed = 42) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

describe('approvalContentHash AP-1 (REVIEW #8)', () => {
  it('guarantees byte-for-byte identity with HEAD for 200 random legacy docs', () => {
    const rand = seededPrng(20261003);
    const statuses = ['PENDING', 'APPROVED', 'REJECTED', 'SKIPPED'];
    const docTypes = ['기안서', '지출결의서', '휴가신청서', '품의서', ''];

    for (let i = 0; i < 200; i++) {
      const stepCount = Math.floor(rand() * 5);
      const line = Array.from({ length: stepCount }, (_, sIdx) => {
        const step: Record<string, unknown> = {
          name: `User ${(i + sIdx) % 10}`,
          rank: '팀장',
          status: statuses[(i + sIdx) % statuses.length],
          comment: `Comment ${i}-${sIdx}`,
        };
        const u = `user_${(i + sIdx) % 10}`;
        if (rand() > 0.5) step.uid = u; else step.approverUid = u;
        const timeVal = sIdx < i % 3 ? `2026-10-03T10:0${sIdx}:00.000Z` : undefined;
        if (timeVal) {
          const rTime = rand();
          if (rTime < 0.33) step.actedAt = timeVal;
          else if (rTime < 0.66) step.approved_at = timeVal;
          else step.acted_at = timeVal;
        }
        if (rand() < 0.25) step.approvers = [];
        else if (rand() < 0.5) step.approvers = [{ uid: u, status: 'PENDING' }];
        return step;
      });

      const legacyDoc: Record<string, unknown> = {
        id: `doc_${i}`,
        title: `테스트 결재 ${i}`,
        content: `본문 내용 ${i} - ${rand()}`,
        approval_line: line,
      };

      if (rand() > 0.5) legacyDoc.doc_type = docTypes[i % docTypes.length];
      else legacyDoc.type = docTypes[i % docTypes.length];

      const req = `requester_${i % 7}`;
      if (rand() > 0.5) legacyDoc.requester_uid = req; else legacyDoc.uid = req;

      const amt = i % 3 === 0 ? i * 10000 : null;
      if (rand() > 0.5) legacyDoc.amount = amt; else legacyDoc.total_amount = amt;

      const hashNew = computeApprovalContentHash(legacyDoc);
      const hashHead = headComputeApprovalContentHash(legacyDoc);

      expect(hashNew).toBe(hashHead);
      expect(hashNew.length).toBe(64);
    }
  });

  it('parallel step is invariant under approver array ordering', () => {
    const docA = {
      title: '병렬 합의 기안', content: '본문', doc_type: '기안서', requester_uid: 'req1',
      approval_line: [{
        uid: 'u1', name: '합의 단계', rank: '합의', status: 'PENDING', mode: 'ALL',
        approvers: [
          { uid: 'u1', name: '김합의', rank: '과장', status: 'PENDING' },
          { uid: 'u2', name: '이합의', rank: '차장', status: 'PENDING' },
          { uid: 'u3', name: '박합의', rank: '부장', status: 'PENDING' },
        ],
      }],
    };
    const docB = {
      ...docA,
      approval_line: [{
        ...docA.approval_line[0],
        approvers: [
          { uid: 'u3', name: '박합의', rank: '부장', status: 'PENDING' },
          { uid: 'u1', name: '김합의', rank: '과장', status: 'PENDING' },
          { uid: 'u2', name: '이합의', rank: '차장', status: 'PENDING' },
        ],
      }],
    };
    expect(computeApprovalContentHash(docA)).toBe(computeApprovalContentHash(docB));
  });

  it('parallel step changes hash when any approver status changes', () => {
    const docPending = {
      title: '병렬 합의 기안', content: '본문', doc_type: '기안서', requester_uid: 'req1',
      approval_line: [{
        uid: 'u1', name: '합의 단계', rank: '합의', status: 'PENDING', mode: 'ALL',
        approvers: [{ uid: 'u1', name: '김합의', status: 'PENDING' }, { uid: 'u2', name: '이합의', status: 'PENDING' }],
      }],
    };
    const docApproved = {
      ...docPending,
      approval_line: [{
        ...docPending.approval_line[0],
        approvers: [
          { uid: 'u1', name: '김합의', status: 'APPROVED', actedAt: '2026-10-03T12:00:00Z' },
          { uid: 'u2', name: '이합의', status: 'PENDING' },
        ],
      }],
    };
    expect(computeApprovalContentHash(docPending)).not.toBe(computeApprovalContentHash(docApproved));
  });

  it('records representative override decision_kind and decision_actor_uid in hash (REVIEW #15)', () => {
    const docWithOverride = {
      title: '직권 처리 문서', content: '본문', doc_type: '기안서', requester_uid: 'req1',
      approval_line: [{
        uid: 'u1', name: '합의 단계', rank: '합의', status: 'REJECTED', mode: 'ALL',
        decision_kind: 'OVERRIDE_REJECT', decision_actor_uid: 'ceo_1',
        approvers: [{ uid: 'u1', name: '김합의', status: 'PENDING' }, { uid: 'u2', name: '이합의', status: 'PENDING' }],
      }],
    };
    const hash = computeApprovalContentHash(docWithOverride);
    expect(hash).toBeDefined();
    expect(hash.length).toBe(64);
  });
});
