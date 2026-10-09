export interface WarehouseShortsItem {
  id: string;
  itemId: string;
  listId: string;
  name: string;
  title: string;
  status: string;
  assignee: string;
  date: string;
  progress: number;
  safety: number | null;
  shortage: number | null;
  quantity: number;
  leadTimeDays?: number | null;
  relations: Array<{ id: string; name: string; detail: string }>;
  logs: Array<{ id: string; timestamp: string; user: string; action: string }>;
}

