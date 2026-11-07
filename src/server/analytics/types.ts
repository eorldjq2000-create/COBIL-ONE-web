export interface DashboardSalesKpi {
  month_total: string;
  month_count: number;
  new_count: number;
}

export interface DashboardTopParty {
  party_id: string;
  party_name: string;
  amount: string;
}

export interface DashboardProductionKpi {
  in_progress: number;
  total: number;
  pct: number;
}

export interface DashboardApprovalsKpi {
  pending: number;
}

export interface DashboardPartiesKpi {
  new_this_month: number;
}

export interface DashboardExpensesKpi {
  month_total: string;
  month_count: number;
}

export interface DashboardResponse {
  sales?: DashboardSalesKpi;
  top_parties: DashboardTopParty[];
  production: DashboardProductionKpi;
  approvals: DashboardApprovalsKpi;
  parties: DashboardPartiesKpi;
  expenses?: DashboardExpensesKpi;
  sales_hidden?: boolean;
  expenses_hidden?: boolean;
}

export interface DailyOverviewPoint {
  date: string;
  sales: string;
  expenses?: string;
}

export interface OverviewResponse {
  month: string;
  sales: {
    total: string;
    count: number;
  };
  expenses?: {
    total: string;
    count: number;
  };
  daily: DailyOverviewPoint[];
  days_in_month: number;
  current_day: number;
  sales_hidden?: boolean;
  expenses_hidden?: boolean;
}

export interface ProductAnalyticsItem {
  product_id: string;
  product_name: string;
  sales_amount: string;
  total_qty: number;
}

export interface ProductsResponse {
  products: ProductAnalyticsItem[];
}

export interface AbcAnalyticsItem {
  product_id: string;
  product_name: string;
  sales_amount: string;
  margin_rate: number;
  cumulative_sales_ratio: number;
  abc_class: 'A' | 'B' | 'C';
}

export interface AbcResponse {
  items: AbcAnalyticsItem[];
  data: AbcAnalyticsItem[];
}
