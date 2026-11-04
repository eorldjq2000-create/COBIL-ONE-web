import type { AppUser } from '@/contexts/AuthContext'
import { hasPermission } from '@/utils/permissions'
import { hasModuleForUser } from '@/hooks/sidebar/hasModuleForUser'
import type { DashboardShortcut, DashboardTab } from './dashboardTypes'

interface UseDashboardShortcutClickOptions {
  appUser: AppUser | null
  setDashboardTab: (tab: DashboardTab) => void
  setSearchQuery: (query: string) => void
  navigate: (path: string) => void
  showError: (message: string) => void
}

export function useDashboardShortcutClick({ appUser, setDashboardTab, setSearchQuery, navigate, showError }: UseDashboardShortcutClickOptions) {
  return (shortcut: DashboardShortcut) => {
    if (shortcut.permissionKey && !hasPermission(appUser, shortcut.permissionKey)) {
      showError('해당 모듈 접근 권한이 없습니다.')
      return
    }
    const dashboardTab = getDashboardTab(shortcut.path)
    if (dashboardTab) {
      setDashboardTab(dashboardTab)
      setSearchQuery('')
      if (typeof window !== 'undefined') window.history.pushState(null, '', shortcut.path)
      return
    }
    if (shortcut.moduleId === 'core' || hasModuleForUser(appUser, shortcut.moduleId)) {
      navigate(shortcut.path)
      return
    }
    showError(`"${shortcut.name}" 모듈은 현재 구독되어 있지 않습니다.`)
  }
}

function getDashboardTab(path: string): DashboardTab | null {
  if (!path.startsWith('/dashboard?tab=')) return null
  const tab = path.split('tab=')[1]
  return tab === 'ai' || tab === 'calendar' || tab === 'inventory' ? tab : null
}
