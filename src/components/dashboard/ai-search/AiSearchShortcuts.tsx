import { ArrowDown, Lock } from 'lucide-react'
import type { AppUser } from '@/contexts/AuthContext'
import type { DashboardShortcut } from '@/app/[lang]/dashboard/components/dashboardTypes'
import { hasPermission } from '@/utils/permissions'
import { hasModuleForUser } from '@/hooks/sidebar/hasModuleForUser'

interface AiSearchShortcutsProps {
  appUser: AppUser | null
  searchQuery: string
  shortcuts: DashboardShortcut[]
  t: (key: string) => string
  onShortcutClick: (shortcut: DashboardShortcut) => void
}

export function AiSearchShortcuts({ appUser, searchQuery, shortcuts, t, onShortcutClick }: AiSearchShortcutsProps) {
  return <div className="space-y-2 w-full"><span className="text-[11px] font-bold text-neutral-400 dark:text-neutral-500 uppercase tracking-wider block text-center sm:text-left">{searchQuery.trim() ? t('검색 결과') : t('추천 빠른 가기')}</span><div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 w-full">{shortcuts.slice(0, 6).map((shortcut) => <ShortcutCard key={shortcut.name} shortcut={shortcut} appUser={appUser} t={t} onClick={() => onShortcutClick(shortcut)} />)}</div></div>
}

function ShortcutCard({ shortcut, appUser, t, onClick }: { shortcut: DashboardShortcut; appUser: AppUser | null; t: (key: string) => string; onClick: () => void }) {
  const subscriptionLocked = shortcut.moduleId !== 'core' && !hasModuleForUser(appUser, shortcut.moduleId)
  const permissionLocked = shortcut.permissionKey ? !hasPermission(appUser, shortcut.permissionKey) : false
  const isLocked = subscriptionLocked || permissionLocked
  return <button onClick={onClick} className={`bg-white/80 dark:bg-neutral-900/60 hover:bg-white dark:hover:bg-neutral-900 border border-neutral-200/60 dark:border-neutral-800 p-3 rounded-xl text-left transition-all hover:scale-[1.02] flex items-center justify-between gap-2 shadow-sm ${isLocked ? 'opacity-60' : ''}`}><div className="min-w-0"><span className="text-xs font-bold text-neutral-800 dark:text-neutral-200 truncate block">{t(shortcut.name)}</span><span className="text-[10px] text-neutral-400 dark:text-neutral-500 truncate block mt-0.5">{t(shortcut.desc)}</span></div>{isLocked ? <Lock className="w-3.5 h-3.5 text-orange-500 shrink-0 bg-orange-100 dark:bg-orange-950/50 p-0.5 rounded" /> : <ArrowDown className="w-3 h-3 text-blue-500 -rotate-90 shrink-0" />}</button>
}
