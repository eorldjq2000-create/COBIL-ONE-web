import { LucideIcon } from 'lucide-react'

export interface ErpSubItem {
  key: string
  href: string
  label: string
  disabled?: boolean
}

export interface ErpGroup {
  key: string
  label: string
  items: ErpSubItem[]
}

export interface ErpModuleDef {
  key: string
  permissionKey: string
  label: string
  icon: LucideIcon
  enabled: boolean
  groups: ErpGroup[]
}

export interface ErpItemSource {
  module: string
  itemKey: string
}

export interface CategoryItem {
  key: string
  href: string
  label: string
  disabled?: boolean
  sources: ErpItemSource[]
  restricted?: boolean
  requiredRole?: string[]
}

export interface CategoryGroup {
  key: string
  label: string
  items: CategoryItem[]
}

export interface ErpCategoryDef {
  key: string
  label: string
  icon: LucideIcon
  groups: CategoryGroup[]
}

export type ItemLockType = 'billing' | 'permission' | 'role' | null

export interface ItemAccessResult {
  hidden: boolean
  lock: ItemLockType
  lockLabel?: string
}
