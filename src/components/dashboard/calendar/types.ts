export interface DashboardCalendarEvent {
  id: string
  title: string
  description: string
  date: string
  end_date?: string
  color: string
  created_by: string
  uid?: string
  branch_id?: string
}

export const DASHBOARD_CALENDAR_COLORS = [
  { id: 'blue', className: 'bg-blue-500', label: '파랑 (일반)' },
  { id: 'red', className: 'bg-red-500', label: '빨강 (중요/출고)' },
  { id: 'green', className: 'bg-emerald-500', label: '초록 (입고/완료)' },
  { id: 'orange', className: 'bg-orange-500', label: '주황 (주의/대기)' },
  { id: 'purple', className: 'bg-purple-500', label: '보라 (기타)' },
]
