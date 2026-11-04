export interface DashboardWidgetVisibility {
  finance: boolean;
  sales: boolean;
  warehouse: boolean;
  mes: boolean;
  approval: boolean;
  qms: boolean;
  hr: boolean;
  oee: boolean;
  cashflow: boolean;
}

export const DEFAULT_WIDGET_VISIBILITY: DashboardWidgetVisibility = {
  finance: true,
  sales: true,
  warehouse: true,
  mes: true,
  approval: true,
  qms: true,
  hr: true,
  oee: true,
  cashflow: true,
};

export interface MesSummaryData {
  activeOrderCount: number;
  topOrderName: string;
  progress: number | null;
}

export interface QmsSummaryData {
  totalInspections: number;
  passRate: number | null;
  activeNcrs: number;
}

export interface HrSummaryData {
  totalStaff: number;
  attendanceRate: number | null;
}

export interface OeeSummaryData {
  oeePercent: number;
  grade: string;
}

export function computePassRate(total: number, passed: number): number | null {
  return total <= 0 ? null : Math.round((passed / total) * 100);
}

export function computeAttendanceRate(recordsCount: number, presentCount: number): number | null {
  return recordsCount <= 0 ? null : Math.round((presentCount / recordsCount) * 100);
}

export function getInitialDashboardMetrics() {
  return {
    qms: { totalInspections: 0, passRate: null as number | null, activeNcrs: 0 },
    hr: { totalStaff: 0, attendanceRate: null as number | null },
    oee: null as OeeSummaryData | null,
  };
}
