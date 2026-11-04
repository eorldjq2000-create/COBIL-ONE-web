import { User } from "firebase/auth";
import { AppUser, FirestoreUserData } from "./authTypes";

export function buildAppUser(
  user: User,
  baseUserData: FirestoreUserData | null,
  isAdminFlag: boolean
): AppUser | null {
  if (baseUserData) {
    let finalSubStatus = baseUserData.subscriptionStatus || null;
    let finalPlanType = baseUserData.planType;

    if (baseUserData.subscription_end_date) {
      const now = new Date();
      const subEndDate = baseUserData.subscription_end_date;
      const expireDate = typeof subEndDate === 'object' && subEndDate !== null && 'toDate' in subEndDate && typeof subEndDate.toDate === 'function'
        ? subEndDate.toDate()
        : typeof subEndDate === 'object' && subEndDate !== null && 'seconds' in subEndDate
        ? new Date(subEndDate.seconds * 1000)
        : new Date(subEndDate as string | number | Date);

      if (now > expireDate && baseUserData.subscriptionStatus !== 'FREE') {
        finalSubStatus = 'EXPIRED';
        finalPlanType = 'FREE';
      }
    }

    return {
      uid: user.uid,
      email: baseUserData.email || user.email || '',
      company_code: baseUserData.company_code || null,
      company_name: baseUserData.company_name || null,
      role: isAdminFlag ? "admin" : (baseUserData.role || null),
      user_name: baseUserData.user_name || "Unknown",
      rank: baseUserData.rank || (baseUserData.role === "master" ? "대표" : "사원"),
      permission_level: baseUserData.permission_level || (baseUserData.role === "master" ? 99 : 1),
      planType: finalPlanType,
      subscriptionStatus: finalSubStatus,
      expire_date: baseUserData.expire_date || null,
      maxStaff: baseUserData.maxStaff || 0,
      maxLists: baseUserData.maxLists || 0,
      is_blocked: baseUserData.is_blocked || false,
    };
  }

  if (isAdminFlag) {
    return {
      uid: user.uid,
      email: user.email || "",
      company_code: null,
      company_name: "최고 관리자",
      role: "admin",
      user_name: "관리자",
      rank: "대표",
      permission_level: 99,
      planType: "COMPANY_UNLIMITED",
      subscriptionStatus: "ACTIVE",
      expire_date: null,
      maxStaff: 9999,
      maxLists: 9999,
      is_blocked: false,
    };
  }

  return null;
}
