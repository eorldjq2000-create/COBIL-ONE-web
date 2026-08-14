import { Calendar as CalendarIcon, LayoutDashboard, Sparkles } from 'lucide-react'

interface DashboardTabsProps {
  activeTab: string
  onChange: (tab: 'ai' | 'custom' | 'calendar') => void
  t: (key: string) => string
}

const tabs = [
  { id: 'ai' as const, label: 'tab.aiSearch', fallback: 'AI 검색 홈', icon: Sparkles, prefix: '🔍' },
  { id: 'custom' as const, label: 'tab.customDashboard', fallback: '커스텀 대시보드', icon: LayoutDashboard, prefix: '🎛️' },
  { id: 'calendar' as const, label: 'tab.calendar', fallback: '일정/캘린더', icon: CalendarIcon, prefix: '📅' },
]

export function DashboardTabs({ activeTab, onChange, t }: DashboardTabsProps) {
  return <div className="flex gap-1.5 bg-neutral-100 dark:bg-neutral-950 p-1.5 rounded-xl border border-neutral-200 dark:border-neutral-800">{tabs.map(tab => {
    const Icon = tab.icon
    const isActive = activeTab === tab.id
    return <button key={tab.id} onClick={() => onChange(tab.id)} className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-bold transition-all ${isActive ? 'bg-white dark:bg-neutral-900 text-blue-600 dark:text-blue-400 shadow-sm border border-neutral-200/50 dark:border-neutral-800' : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-350'}`}><Icon className={`w-4 h-4 ${isActive ? 'text-blue-500' : ''}`} />{tab.prefix} {t(tab.label) || tab.fallback}</button>
  })}</div>
}
