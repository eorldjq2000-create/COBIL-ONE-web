import dayjs from 'dayjs';
import type { AppUser } from '@/contexts/AuthContext';
import { isHqBranch } from '@/lib/branch/isHqBranch';
import { isCompanyWideScope, getViewableBranchSet } from '@/utils/permissions';
import { getClientBranchScope } from '@/lib/branch/clientScope';

export type ApiFetchFn = (url: string, options?: RequestInit) => Promise<Response>;

export async function fetchProductionData({
  appUser,
  currentViewBranchId,
  targetMonth,
  apiFetch = fetch,
}: {
  appUser: AppUser | null;
  currentViewBranchId: string | null;
  targetMonth: string;
  apiFetch?: ApiFetchFn;
}) {
  if (!appUser?.company_code) return null;
  const cc = appUser.company_code;

  const startsOn = dayjs(`${targetMonth}-01`).format('YYYY-MM-DD');
  const endsOn = dayjs(`${targetMonth}-01`).endOf('month').format('YYYY-MM-DD');

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-company-id': cc,
  };
  if (currentViewBranchId && currentViewBranchId !== 'ALL') {
    headers['x-branch-id'] = currentViewBranchId;
  }

  const [whRes, bomRes, orderRes, overviewRes] = await Promise.all([
    apiFetch('/api/v2/r/warehouses', { headers }).catch(() => null),
    apiFetch('/api/v2/r/boms', { headers }).catch(() => null),
    apiFetch('/api/v2/r/production-orders', { headers }).catch(() => null),
    apiFetch(`/api/v2/production/overview?starts_on=${startsOn}&ends_on=${endsOn}`, { headers }).catch(() => null),
  ]);

  let fetchedWarehouses: any[] = [];
  if (whRes && whRes.ok) {
    const whData = await whRes.json().catch(() => ({}));
    const whRows = Array.isArray(whData.rows) ? whData.rows : [];
    fetchedWarehouses = whRows.map((data: any) => {
      const branchId = data.branch_id || '공통';
      const rawName = data.name || data.list_name || '';
      const displayName = rawName.startsWith('[') ? rawName : `[${branchId}] ${rawName}`;
      return { id: data.id, name: displayName, list_name: rawName, ...data, branch_id: branchId };
    });
  }

  const isMaster = isCompanyWideScope(appUser?.rank, appUser?.role);
  const isHQView = !currentViewBranchId || currentViewBranchId === 'ALL' || isHqBranch(currentViewBranchId);

  if (getClientBranchScope() === 'ALL') {
    if (!isMaster || !isHQView) {
      if (isMaster) {
        fetchedWarehouses = fetchedWarehouses.filter(w =>
          w.branch_id === '공통' || w.branch_id === currentViewBranchId
        );
      } else {
        const viewable = getViewableBranchSet(appUser?.rank, appUser?.role, appUser?.branch, appUser?.custom_permissions?.allowedBranches);
        fetchedWarehouses = fetchedWarehouses.filter(w =>
          w.branch_id === '공통' || (viewable !== 'ALL' && viewable.has(w.branch_id))
        );
      }
    }
  }

  const getPriority = (branchId: string) => {
    if (branchId === '공통' || branchId === '공용') return 1;
    if (isHqBranch(branchId)) return 2;
    return 3;
  };

  fetchedWarehouses.sort((a, b) => {
    const pA = getPriority(a.branch_id);
    const pB = getPriority(b.branch_id);
    if (pA !== pB) return pA - pB;
    if (pA === 3 && a.branch_id !== b.branch_id) {
      return a.branch_id.localeCompare(b.branch_id);
    }
    const aName = a.name.split('] ')[1] || a.name;
    const bName = b.name.split('] ')[1] || b.name;
    return aName.localeCompare(bName);
  });

  let bomsData: any[] = [];
  if (bomRes && bomRes.ok) {
    const bomData = await bomRes.json().catch(() => ({}));
    bomsData = Array.isArray(bomData.rows) ? bomData.rows : [];
  }

  let ordersData: any[] = [];
  if (orderRes && orderRes.ok) {
    const ordData = await orderRes.json().catch(() => ({}));
    ordersData = Array.isArray(ordData.rows) ? ordData.rows : [];
  }

  if (getClientBranchScope() === 'ALL') {
    const isDirectorOrAbove = isCompanyWideScope(appUser?.rank, appUser?.role);
    if (!isDirectorOrAbove) {
      const viewableSet = getViewableBranchSet(appUser?.rank, appUser?.role, appUser?.branch, appUser?.custom_permissions?.allowedBranches);
      const viewableWIds = fetchedWarehouses
        .filter(w => !w.branch_id || w.branch_id === 'ALL' || (viewableSet !== 'ALL' && viewableSet.has(w.branch_id)))
        .map((w: any) => w.id);
      if (viewableWIds.length > 0) {
        ordersData = ordersData.filter(o => viewableWIds.includes(o.warehouse_id));
      }
    }
  }

  let overviewSummary: any = null;
  if (overviewRes && overviewRes.ok) {
    const ovData = await overviewRes.json().catch(() => ({}));
    overviewSummary = ovData.summary || null;
  }

  return {
    warehouses: fetchedWarehouses,
    boms: bomsData,
    orders: ordersData,
    snapshotData: overviewSummary,
  };
}
