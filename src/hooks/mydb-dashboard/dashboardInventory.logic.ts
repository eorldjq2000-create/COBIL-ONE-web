import type { Item, InventoryList } from "./types";
import {
  getItemDisplayStatus,
  getExpirationDays,
} from "@/components/inventory/item-table/getItemExpirationStatus";

export function sortDashboardItems<T extends Item>(
  items: T[],
  lists: Pick<InventoryList, "list_id" | "list_name">[],
  sortColumn: string,
  sortDirection: "asc" | "desc",
  todayKst: string
): T[] {
  return [...items].sort((a, b) => {
    const getListName = (it: Item) =>
      lists.find((l) => l.list_id === it.list_id)?.list_name || "-";
    const getStatus = (it: Item) => getItemDisplayStatus(it as any, todayKst);

    let aVal: any = a.item_name;
    let bVal: any = b.item_name;

    if (sortColumn === "item_name") {
      aVal = a.item_name;
      bVal = b.item_name;
    } else if (sortColumn === "sku_code") {
      aVal = a.sku_code || "";
      bVal = b.sku_code || "";
    } else if (sortColumn === "quantity") {
      aVal = a.quantity;
      bVal = b.quantity;
    } else if (sortColumn === "safety_stock") {
      aVal = a.safety_stock;
      bVal = b.safety_stock;
    } else if (sortColumn === "list_name") {
      aVal = getListName(a);
      bVal = getListName(b);
    } else if (sortColumn === "status") {
      aVal = getStatus(a);
      bVal = getStatus(b);
    }

    if (typeof aVal === "number" && typeof bVal === "number") {
      return sortDirection === "asc" ? aVal - bVal : bVal - aVal;
    }

    return sortDirection === "asc"
      ? String(aVal).localeCompare(String(bVal))
      : String(bVal).localeCompare(String(aVal));
  });
}

export function computeInventorySignals(
  items: Item[],
  todayKst: string
): { lowStock: Item[]; expiring: Item[] } {
  const lowStock = items.filter(
    (item) => item.status === "부족" || item.status === "품절"
  );

  const expiring: Item[] = [];
  for (const item of items) {
    const diffDays = getExpirationDays(item.expiration_date, todayKst);
    if (diffDays !== null && diffDays <= 30) {
      expiring.push({ ...item, _diffDays: diffDays });
    }
  }

  expiring.sort((a, b) => (a._diffDays ?? 0) - (b._diffDays ?? 0));

  return { lowStock, expiring };
}

export function paginate<T>(items: T[], page: number, perPage = 50): T[] {
  return items.slice((page - 1) * perPage, page * perPage);
}

export function totalPagesOf(n: number, perPage = 50): number {
  return Math.max(1, Math.ceil(n / perPage));
}
