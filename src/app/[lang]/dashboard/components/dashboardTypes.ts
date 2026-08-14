import type { UserPermissions } from '@/contexts/AuthContext'

export interface DashboardShortcut {
  name: string
  path: string
  desc: string
  moduleId: string
  keywords: string[]
  permissionKey?: keyof UserPermissions
}

export type DashboardTab = 'ai' | 'calendar' | 'custom' | 'inventory'
