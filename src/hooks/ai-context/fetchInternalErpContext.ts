import type { AppUser } from "@/contexts/AuthContext";
import {
  fetchInventoryContext,
  fetchApprovalsContext,
  fetchHrContext,
  fetchSettingsContext,
  fetchFinanceContext,
} from "./domainContextFetchers";
import {
  fetchMeetingsContext,
  fetchShipmentsContext,
  fetchNoticesContext,
  fetchSalesContext,
  fetchProductionContext,
} from "./operationsContextFetchers";

export async function fetchInternalErpContext(
  userQuery: string,
  appUser: AppUser | null,
  hasPermission: (module: string) => boolean
): Promise<string> {
  const cc = appUser?.company_code;
  if (!cc) return "";

  const contextParts: string[] = [];
  const promises: Promise<void>[] = [];

  if (/재고|자재|물품|창고/i.test(userQuery)) {
    promises.push(
      fetchInventoryContext(cc, hasPermission).then(res => { if (res) contextParts.push(res); })
    );
  }

  if (/결재|승인/i.test(userQuery)) {
    promises.push(
      fetchApprovalsContext(cc, appUser).then(res => { if (res) contextParts.push(res); })
    );
  }

  if (/인사|급여|월급|연차|휴가/i.test(userQuery)) {
    promises.push(
      fetchHrContext(cc, appUser, hasPermission).then(res => { if (res) contextParts.push(res); })
    );
  }

  if (/설정|요금|플랜|관리자/i.test(userQuery)) {
    promises.push(
      fetchSettingsContext(appUser).then(res => { if (res) contextParts.push(res); })
    );
  }

  if (/지출|돈|금액|잔액|전표|회계/i.test(userQuery)) {
    promises.push(
      fetchFinanceContext(cc, hasPermission).then(res => { if (res) contextParts.push(res); })
    );
  }

  if (/회의|미팅|일정/i.test(userQuery)) {
    promises.push(
      fetchMeetingsContext(cc, appUser).then(res => { if (res) contextParts.push(res); })
    );
  }

  if (/출하|배송|송장|택배/i.test(userQuery)) {
    promises.push(
      fetchShipmentsContext(cc, hasPermission).then(res => { if (res) contextParts.push(res); })
    );
  }

  if (/공지|게시/i.test(userQuery)) {
    promises.push(
      fetchNoticesContext(cc).then(res => { if (res) contextParts.push(res); })
    );
  }

  if (/매출|영업|계약|수주/i.test(userQuery)) {
    promises.push(
      fetchSalesContext(cc, hasPermission).then(res => { if (res) contextParts.push(res); })
    );
  }
  
  if (/생산|작업지시|공정/i.test(userQuery)) {
    promises.push(
      fetchProductionContext(cc, hasPermission).then(res => { if (res) contextParts.push(res); })
    );
  }

  await Promise.all(promises);
  return contextParts.join("");
}
