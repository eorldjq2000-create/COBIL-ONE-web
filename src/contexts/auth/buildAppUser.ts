import { User } from "firebase/auth";
import { AppUser } from "./types";
import { resolveCompanyMatrix } from "@/utils/permissions/clientPermissions";
import type { ModuleId } from "@/lib/billing/seatTypes";

declare module "./types" {
  interface AppUser {
    moduleAccess?: ModuleId[];
  }
}

/**
 * Builds standard AppUser object for admin users.
 */
export function buildAdminAppUser(currentUser: User): AppUser {
  return {
    uid: currentUser.uid,
    email: currentUser.email || "",
    company_code: null,
    company_name: "최고 관리자",
    role: "admin",
    user_name: "관리자",
    rank: "대표",
    permission_level: 99,
    planType: "COMPANY_UNLIMITED",
    isProOrAbove: true,
    subscriptionStatus: "ACTIVE",
    activeModules: {
      core: { status: "ACTIVE" },
      finance: { status: "ACTIVE" },
      sales: { status: "ACTIVE" },
      production: { status: "ACTIVE" },
      hr: { status: "ACTIVE" },
      approval: { status: "ACTIVE" },
    },
    maxStaff: 9999,
    maxLists: 9999,
    serviceCredits: 999999,
    ai_token_balance: 999999,
    is_blocked: false,
    is_approved: true,
    custom_permissions: null,
    companyDefaultWriteRank: 1,
    rankPermissionMatrix: null,
    branch_uid: null,
    allowed_branch_uids: [],
    branch_isolation: false,
    branch_isolation_state: 'off',
  };
}

/**
 * Merges Firestore User, Company, and Security data into a normalized AppUser object.
 */
export function buildAppUserFromData(
  currentUser: User,
  baseUserData: any,
  companyDataCache: any,
  hasPinSetFlag: boolean,
  isAdminFlag: boolean
): AppUser | null {
  if (!baseUserData && !isAdminFlag) {
    return null;
  }

  if (baseUserData) {
    const merged = { ...baseUserData };

    if (companyDataCache) {
      merged.planType = companyDataCache.planType;
      merged.subscriptionStatus = companyDataCache.subscriptionStatus;
      merged.subscription_end_date = companyDataCache.subscription_end_date;
      merged.maxStaff = companyDataCache.maxStaff;
      merged.maxLists = companyDataCache.maxLists;
      merged.activeModules = companyDataCache.activeModules;
      merged.company_name =
        companyDataCache.company_name ||
        companyDataCache.companyName ||
        companyDataCache.name ||
        merged.company_name;
      // 크레딧 출처는 회사 문서 우선(서버 prepare-subscription·pay-with-credits 와 동일). 순서를 바꾸면 화면≠서버로 결제가 막힌다.
      merged.serviceCredits =
        companyDataCache.serviceCredits ?? merged.serviceCredits;
      merged.ai_token_balance =
        companyDataCache.ai_token_balance ?? merged.ai_token_balance;
    }

    if (merged.subscription_end_date) {
      const now = new Date();
      const expireDate = merged.subscription_end_date.toDate
        ? merged.subscription_end_date.toDate()
        : new Date(
            merged.subscription_end_date.seconds
              ? merged.subscription_end_date.seconds * 1000
              : merged.subscription_end_date
          );

      if (now > expireDate && merged.subscriptionStatus !== "FREE") {
        merged.subscriptionStatus = "EXPIRED";
        merged.planType = "FREE";
      }
    }

    return {
      uid: currentUser.uid,
      email: merged.email || currentUser.email,
      company_code: merged.company_code || null,
      company_name: merged.company_name || null,
      role: isAdminFlag ? "admin" : merged.role || null,
      user_name: merged.user_name || "Unknown",
      rank:
        merged.role === "master" ? "대표" : merged.rank || "사원",
      permission_level:
        merged.permission_level ||
        (merged.role === "master" || merged.rank === "대표" ? 99 : 10),
      planType: merged.planType || null,
      isProOrAbove:
        ["COMPANY_10", "COMPANY_15", "COMPANY_UNLIMITED"].includes(
          merged.planType
        ) ||
        merged.role === "master" ||
        merged.planType === "CUSTOM_MODULES",
      subscriptionStatus: merged.subscriptionStatus || null,
      subscription_end_date: merged.subscription_end_date || null,
      activeModules: merged.activeModules || null,
      billingCycle: merged.billingCycle || null,
      maxStaff: merged.maxStaff || 0,
      maxLists: merged.maxLists || 0,
      serviceCredits: Number(merged.serviceCredits || 0),
      ai_token_balance: Number(merged.ai_token_balance ?? 10000),
      is_blocked: merged.is_blocked || false,
      is_approved: merged.is_approved !== false,
      hasPinSet: hasPinSetFlag,
      employee_id: merged.employee_id || undefined,
      custom_permissions: merged.custom_permissions || null,
      companyDefaultWriteRank:
        companyDataCache?.permissionSettings?.defaultWriteRankLevel ?? 4,
      rankPermissionMatrix: resolveCompanyMatrix(companyDataCache),
      mfa_enabled: merged.mfa_enabled === true,
      mfa_enrolled_at: merged.mfa_enrolled_at || null,
      moduleAccess: Array.isArray(merged.moduleAccess)
        ? (merged.moduleAccess as ModuleId[])
        : undefined,
      branch_uid:
        typeof merged.branch_uid === "string"
          ? merged.branch_uid
          : null,
      allowed_branch_uids: Array.isArray(merged.allowed_branch_uids)
        ? merged.allowed_branch_uids.filter(
            (id: unknown): id is string => typeof id === "string"
          )
        : [],
      branch_isolation: companyDataCache?.branch_isolation === true,
      branch_isolation_state: !companyDataCache
        ? 'unknown'
        : companyDataCache.branch_isolation === true
        ? 'on'
        : 'off',
    };
  }

  if (isAdminFlag) {
    return buildAdminAppUser(currentUser);
  }

  return null;
}
