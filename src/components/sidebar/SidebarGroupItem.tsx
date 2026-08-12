"use client"

import React from "react"
import Link from "next/link"
import { ChevronDown, ChevronRight, Lock } from "lucide-react"

interface SidebarGroupItemProps {
  modKey: string
  group: any
  currentActiveGroup: string | null
  hasModulePermission: boolean
  isSubItemActive: (href: string) => boolean
  toggleGroup: (modKey: string, groupKey: string) => void
  handleLockedMenuClick: (name: string) => void
  onClose: () => void
  t: (key: string) => string
}

export function SidebarGroupItem({
  modKey,
  group,
  currentActiveGroup,
  hasModulePermission,
  isSubItemActive,
  toggleGroup,
  handleLockedMenuClick,
  onClose,
  t
}: SidebarGroupItemProps) {
  const isGroupExpanded = currentActiveGroup === group.key
  const hasActiveSub = group.items.some((item: any) => isSubItemActive(item.href))

  return (
    <div className="space-y-1">
      <button
        onClick={() => toggleGroup(modKey, group.key)}
        className={`flex items-center justify-between w-full py-2 px-3 rounded-lg text-sm font-semibold transition-all ${
          hasActiveSub
            ? 'bg-blue-50/80 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400 font-bold'
            : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800/80'
        }`}
      >
        <span className="truncate">{group.label}</span>
        {isGroupExpanded ? (
          <ChevronDown className="w-3.5 h-3.5 shrink-0 text-blue-500" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 shrink-0 text-neutral-400" />
        )}
      </button>

      {isGroupExpanded && (
        <div className="pl-3 space-y-1 py-0.5 border-l border-blue-200 dark:border-blue-900/50 ml-3">
          {group.items.map((sub: any, sIdx: number) => {
            const isActive = isSubItemActive(sub.href)

            const handleSubClick = (e: React.MouseEvent) => {
              if (sub.disabled) {
                e.preventDefault()
                return
              }
              if (sub.isLocked) {
                e.preventDefault()
                return
              }
              if (!hasModulePermission) {
                e.preventDefault()
                handleLockedMenuClick(sub.label)
                return
              }
              onClose()
            }

            return (
              <Link
                key={sIdx}
                href={sub.disabled ? "#" : sub.href}
                prefetch={false}
                onClick={handleSubClick}
                className={`flex items-center justify-between text-xs py-1.5 px-3 rounded-md truncate transition-colors ${
                  isActive
                    ? "bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-300 font-bold shadow-2xs"
                    : "text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 font-medium"
                } ${sub.isLocked || sub.disabled ? "opacity-50 cursor-not-allowed" : ""}`}
              >
                <span className="truncate">{sub.label}</span>
                {sub.disabled && (
                  <span className="ml-1.5 px-1.5 py-0.5 text-[10px] font-bold bg-neutral-200 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300 rounded shrink-0">
                    {t('준비중') || '준비중'}
                  </span>
                )}
                {sub.isLocked && !sub.disabled && <Lock className="w-3 h-3 text-neutral-400 shrink-0 ml-1.5" />}
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
