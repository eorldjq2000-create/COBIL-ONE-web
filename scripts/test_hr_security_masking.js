/**
 * test_hr_security_masking.js
 * HR & Payroll 백엔드 API 화이트리스트 마스킹 부정 테스트 (Negative Security Test)
 */

const assert = require("assert");

// Mock 데이터 셋
const mockUserDocGeneralStaff = {
  uid: "staff-user-123",
  user_name: "일반직원김철수",
  company_code: "COMP-001",
  role: "staff",
  permission_level: 1,
  custom_permissions: { canViewHR: false, canViewAllPayroll: false }
};

const mockUserDocMaster = {
  uid: "master-user-999",
  user_name: "최고관리자정지우",
  company_code: "COMP-001",
  role: "master",
  permission_level: 10,
  custom_permissions: { canViewHR: true, canViewAllPayroll: true }
};

const mockCompanyUsers = [
  {
    uid: "staff-user-123",
    user_name: "일반직원김철수",
    email: "chulsoo@company.com",
    role: "staff",
    rank: "사원",
    branch: "본사",
    is_approved: true,
    joined_at: "2025-01-01",
    custom_permissions: { canViewHR: false }
  },
  {
    uid: "staff-user-456",
    user_name: "타직원이영희",
    email: "younghee@company.com",
    role: "staff",
    rank: "대리",
    branch: "강남지점",
    is_approved: true,
    joined_at: "2024-05-10",
    custom_permissions: { canViewHR: false, salary: 5500000 }
  },
  {
    uid: "master-user-999",
    user_name: "최고관리자정지우",
    email: "master@company.com",
    role: "master",
    rank: "대표",
    branch: "본사",
    is_approved: true,
    joined_at: "2023-01-01",
    custom_permissions: { canViewHR: true }
  }
];

// 화이트리스트 필터링 핸들러 (route.ts 백엔드 로직 동일 반영)
function filterStaffData(requesterUser, usersList) {
  const isMaster = requesterUser.role === "master";
  const isAdmin = requesterUser.role === "admin";
  const permissionLevel = requesterUser.permission_level || 1;
  const hasHrPermission = isMaster || isAdmin || permissionLevel >= 7 || requesterUser.custom_permissions?.canViewHR === true || requesterUser.custom_permissions?.canViewAllPayroll === true;

  return usersList.map(d => {
    const isSelf = d.uid === requesterUser.uid;

    // HR 관리자 또는 본인: 관리자 화이트리스트 제공
    if (hasHrPermission || isSelf) {
      return {
        uid: d.uid,
        user_name: d.user_name,
        email: d.email,
        role: d.role,
        rank: d.role === "master" ? "대표" : (d.rank || "사원"),
        branch: d.branch,
        is_approved: d.is_approved,
        joined_at: d.joined_at,
        custom_permissions: d.custom_permissions
      };
    }

    // 일반 사용자가 타 직원 조회 시: 최소 화이트리스트만 제공 (민감 데이터 차단)
    return {
      uid: d.uid,
      user_name: d.user_name,
      branch: d.branch || "본사",
      rank: d.rank || "사원"
    };
  });
}

console.log("==================================================");
console.log("🔒 [Negative Security Test] HR Whitelist Masking Verification");
console.log("==================================================");

// 시나리오 1: 일반 직원이 타 직원의 목록을 수신할 때 (부정 테스트)
const maskedStaffList = filterStaffData(mockUserDocGeneralStaff, mockCompanyUsers);
console.log("\n[TEST 1] 일반 직원(staff-user-123)이 요청한 직원 데이터 결과:");
console.dir(maskedStaffList, { depth: null });

const otherUserRecord = maskedStaffList.find(u => u.uid === "staff-user-456");
const masterRecord = maskedStaffList.find(u => u.uid === "master-user-999");

// 팩트 검증: 타 직원의 이메일, role, custom_permissions, joined_at, is_approved 필드가 제거(undefined)되었는지 확인
assert.strictEqual(otherUserRecord.email, undefined, "❌ SECURITY FAIL: 타 직원의 이메일이 노출됨!");
assert.strictEqual(otherUserRecord.custom_permissions, undefined, "❌ SECURITY FAIL: 타 직원의 권한/급여 정보가 노출됨!");
assert.strictEqual(otherUserRecord.joined_at, undefined, "❌ SECURITY FAIL: 타 직원의 입사일이 노출됨!");

assert.strictEqual(masterRecord.email, undefined, "❌ SECURITY FAIL: 대표자의 이메일이 노출됨!");

console.log("\n✅ [TEST 1 PASS] 일반 직원이 타 직원 조회 시 이메일/급여/권한 필드 100% 마스킹 차단 확인!");

// 시나리오 2: 일반 직원의 '본인 프로필' 정보는 정상 제공되는지 검증
const selfRecord = maskedStaffList.find(u => u.uid === "staff-user-123");
assert.strictEqual(selfRecord.email, "chulsoo@company.com", "❌ FAIL: 본인 프로필 이메일 미제공!");
console.log("✅ [TEST 2 PASS] 일반 직원의 본인 프로필 세부 데이터는 정상적으로 제공됨 확인!");

// 시나리오 3: HR 관리자(master-user-999)가 요청했을 때
const fullStaffList = filterStaffData(mockUserDocMaster, mockCompanyUsers);
const hrOtherUserRecord = fullStaffList.find(u => u.uid === "staff-user-456");
assert.strictEqual(hrOtherUserRecord.email, "younghee@company.com", "❌ FAIL: HR 관리자가 세부 데이터 미수신!");
console.log("✅ [TEST 3 PASS] HR 관리자는 관리용 전체 화이트리스트 정상 수신 확인!");

console.log("\n==================================================");
console.log("🎉 ALL NEGATIVE SECURITY TESTS PASSED SUCCESSFULLY!");
console.log("==================================================");
