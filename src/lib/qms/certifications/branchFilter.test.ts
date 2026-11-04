import { describe, it, expect } from 'vitest';
import { filterCertificationsByBranch } from './branchFilter';
import type { CertificationRecord } from './types';

function createMockCert(id: string, branch_uid: string | null): CertificationRecord {
  return {
    id,
    company_code: 'COMP_A',
    branch_uid,
    type: 'ISO 9001',
    name: '품질경영시스템',
    body: 'KSA',
    cert_no: 'CERT-001',
    issued: '2024-01-01',
    expires: '2027-01-01',
    surveillance_dates: [],
    doc_ids: [],
    ncr_ids: [],
    status: 'ACTIVE',
    cost_won: 0,
    notes: '',
    created_at: '2024-01-01',
    created_by: 'user1',
    updated_at: '2024-01-01',
    updated_by: 'user1',
  };
}

describe('Certification Branch Isolation', () => {
  const certs = [
    createMockCert('c1', null),
    createMockCert('c2', 'HQ'),
    createMockCert('c3', 'BRANCH_1'),
    createMockCert('c4', 'BRANCH_2'),
    createMockCert('c5', '공통'),
  ];

  it('allows master or admin to see all certifications', () => {
    const user = { role: 'master', branch_uid: 'BRANCH_1' };
    const filtered = filterCertificationsByBranch(certs, user);
    expect(filtered).toHaveLength(5);
  });

  it('allows HQ branch user to see all certifications (company wide)', () => {
    const user = { role: 'user', branch_uid: 'HQ' };
    const filtered = filterCertificationsByBranch(certs, user);
    expect(filtered).toHaveLength(5);
  });

  it('isolates branch user to allowed branches plus common/null', () => {
    const user = {
      role: 'user',
      branch_uid: 'BRANCH_1',
      allowed_branch_uids: ['BRANCH_1'],
    };
    const filtered = filterCertificationsByBranch(certs, user);
    const ids = filtered.map((c) => c.id);
    expect(ids).toContain('c1'); // null
    expect(ids).toContain('c3'); // BRANCH_1
    expect(ids).toContain('c5'); // 공통
    expect(ids).not.toContain('c2'); // HQ
    expect(ids).not.toContain('c4'); // BRANCH_2
  });
});
