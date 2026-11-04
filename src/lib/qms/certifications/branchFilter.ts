import { normalizeBranchValue, isCompanyWide, allowedBranchUids, type BranchUser } from '@/lib/branch/branchScope';
import type { CertificationRecord } from './types';

export function filterCertificationsByBranch(
  certifications: CertificationRecord[],
  user: BranchUser
): CertificationRecord[] {
  if (!Array.isArray(certifications)) return [];
  if (isCompanyWide(user)) return [...certifications];

  const allowedSet = new Set(allowedBranchUids(user));
  return certifications.filter((cert) => {
    const certBranch = normalizeBranchValue(cert.branch_uid);
    // 지점이 null(미지정)이거나 '공통'인 문서는 전사 공유
    if (certBranch === null || certBranch === '공통') return true;
    return allowedSet.has(certBranch);
  });
}
