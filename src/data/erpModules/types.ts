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
