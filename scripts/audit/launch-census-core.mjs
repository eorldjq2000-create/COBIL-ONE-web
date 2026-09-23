/**
 * Launch Census Core (Pure Function)
 * 운영 데이터 센서스 집계 순수 함수
 *
 * @param {{
 *   users?: Array<Record<string, any> | null | undefined>,
 *   companies?: Array<Record<string, any> | null | undefined>,
 *   admins?: Array<Record<string, any> | null | undefined>,
 *   branchCodes?: Array<Record<string, any> | null | undefined>
 * }} [params]
 * @returns {Record<string, number>}
 */
export function computeCensus({ users = [], companies = [], admins = [], branchCodes = [] } = {}) {
  const safeUsers = Array.isArray(users) ? users : [];
  const safeCompanies = Array.isArray(companies) ? companies : [];
  const safeAdmins = Array.isArray(admins) ? admins : [];
  const safeBranchCodes = Array.isArray(branchCodes) ? branchCodes : [];

  let unverifiedMasters = 0;
  let staffMissingApproval = 0;
  let branchMismatch = 0;
  let withdrawnByStatus = 0;
  let withdrawnByFlag = 0;
  let usersWithServiceCredits = 0;

  for (const u of safeUsers) {
    if (!u) continue;

    // 1. unverifiedMasters: role==='master' 이고 email_verified !== true
    const roleStr = typeof u.role === 'string' ? u.role.toLowerCase() : '';
    const isMaster = roleStr === 'master';
    if (isMaster) {
      const isVerified = u.email_verified === true || u.authEmailVerified === true;
      if (!isVerified) {
        unverifiedMasters++;
      }
    }

    // 2. staffMissingApproval: role 이 staff 계열인데 is_approved 필드가 없거나 boolean 이 아닌 수
    const isStaff = roleStr === 'staff' || roleStr.includes('staff');
    if (isStaff) {
      if (typeof u.is_approved !== 'boolean') {
        staffMissingApproval++;
      }
    }

    // 3. branchMismatch: Users 의 branch 와 branch_id 가 둘 다 있는데 값이 다른 수 + branch 만 있고 branch_id 없는 수
    const hasBranch = u.branch !== undefined && u.branch !== null && u.branch !== '';
    const hasBranchId = u.branch_id !== undefined && u.branch_id !== null && u.branch_id !== '';
    if (hasBranch && (!hasBranchId || u.branch !== u.branch_id)) {
      branchMismatch++;
    }

    // 4. withdrawnByStatus: status==='WITHDRAWN' 수
    if (u.status === 'WITHDRAWN') {
      withdrawnByStatus++;
    }

    // 5. withdrawnByFlag: is_withdrawn===true 수
    if (u.is_withdrawn === true) {
      withdrawnByFlag++;
    }

    // 6. usersWithServiceCredits: Users 에 serviceCredits 가 숫자로 있는 수
    if (typeof u.serviceCredits === 'number') {
      usersWithServiceCredits++;
    }
  }

  // 7. adminsMissingSuperAdminField / adminsSuperAdminTrue
  let adminsMissingSuperAdminField = 0;
  let adminsSuperAdminTrue = 0;
  for (const a of safeAdmins) {
    if (!a || !('superAdmin' in a) || a.superAdmin === undefined || a.superAdmin === null) {
      adminsMissingSuperAdminField++;
    } else if (a.superAdmin === true) {
      adminsSuperAdminTrue++;
    }
  }

  // 8. companiesWithServiceCredits: Companies 에 serviceCredits 숫자로 있는 수
  let companiesWithServiceCredits = 0;
  for (const c of safeCompanies) {
    if (c && typeof c.serviceCredits === 'number') {
      companiesWithServiceCredits++;
    }
  }

  // 9. branchCodesTotal: BranchCodes 문서 수
  const branchCodesTotal = safeBranchCodes.length;

  return {
    unverifiedMasters,
    staffMissingApproval,
    branchMismatch,
    adminsMissingSuperAdminField,
    adminsSuperAdminTrue,
    withdrawnByStatus,
    withdrawnByFlag,
    usersWithServiceCredits,
    companiesWithServiceCredits,
    branchCodesTotal,
  };
}
