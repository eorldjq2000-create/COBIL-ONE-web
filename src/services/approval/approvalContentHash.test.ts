import { describe, expect, it } from 'vitest';
import { computeApprovalContentHash, canonicalizeJson } from './approvalContentHash';

describe('services/approval/approvalContentHash', () => {
  it('canonicalizeJson 은 객체 키 순서와 무관하게 동일한 문자열 생성', () => {
    const objA = { b: 2, a: 1, c: { y: 20, x: 10 } };
    const objB = { a: 1, c: { x: 10, y: 20 }, b: 2 };
    expect(canonicalizeJson(objA)).toBe(canonicalizeJson(objB));
  });

  it('동일한 결재 문서 내용에 대해 항상 일관된 sha256 해시 생성', () => {
    const doc1 = {
      doc_type: '지출결의서',
      title: '비품 구매',
      content: '키보드 및 마우스',
      amount: 150000,
      requester_uid: 'user-1',
      approval_line: [{ uid: 'appr-1', status: 'APPROVED', actedAt: '2026-10-01T09:00:00Z' }],
    };
    const doc2 = {
      amount: 150000,
      doc_type: '지출결의서',
      content: '키보드 및 마우스',
      title: '비품 구매',
      approval_line: [{ status: 'APPROVED', uid: 'appr-1', actedAt: '2026-10-01T09:00:00Z' }],
      requester_uid: 'user-1',
    };

    const hash1 = computeApprovalContentHash(doc1);
    const hash2 = computeApprovalContentHash(doc2);
    expect(hash1).toHaveLength(64);
    expect(hash1).toBe(hash2);
  });

  it('내용이 위변조/수정되면 해시 불일치', () => {
    const original = {
      doc_type: '지출결의서',
      title: '비품 구매',
      content: '키보드 및 마우스',
      amount: 150000,
      requester_uid: 'user-1',
    };
    const tampered = {
      ...original,
      amount: 1500000, // 금액 위변조
    };

    const hashOrig = computeApprovalContentHash(original);
    const hashTampered = computeApprovalContentHash(tampered);
    expect(hashOrig).not.toBe(hashTampered);
  });

  it('단순 결재(결재선 없음)에서도 정상 해시 생성', () => {
    const doc = {
      doc_type: '기안서',
      title: '단독 결재 문서',
      requester_uid: 'user-ceo',
    };
    const hash = computeApprovalContentHash(doc);
    expect(hash).toHaveLength(64);
  });
});
