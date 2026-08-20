export interface WarehouseShortsItem {
  id: string;
  title: string;
  status: string;
  assignee: string;
  date: string;
  progress: number;
  relations: Array<{ id: string; name: string; detail: string }>;
  logs: Array<{ id: string; timestamp: string; user: string; action: string }>;
}
