"use client"

import React from 'react'
import { Lock } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { hasPermission } from '@/utils/permissions'
import { UserPermissions } from '@/contexts/AuthContext'
import { useLanguage } from '@/contexts/LanguageContext'

interface Props {
  permissionKey: keyof UserPermissions
  children: React.ReactNode
  fallback?: React.ReactNode // Optional custom fallback
  showLockIcon?: boolean // Whether to overlay the lock icon (default true)
}

export default function PermissionGuard({ permissionKey, children, fallback, showLockIcon = true }: Props) {
  const { appUser } = useAuth()
  const { t } = useLanguage()

  if (!appUser) return <>{children}</>

  const defaultRank = appUser.companyDefaultWriteRank ?? 4
  const hasAccess = hasPermission(appUser, permissionKey, defaultRank)

  if (hasAccess) {
    return <>{children}</>
  }

  if (fallback) {
    return <>{fallback}</>
  }

  // 텍스트 노드이거나 단일 엘리먼트가 아닌 경우 span으로 감싸서 안전하게 처리
  const content = React.isValidElement(children) 
    ? React.cloneElement(children as React.ReactElement, {
        "aria-disabled": true,
        tabIndex: -1,
        // @ts-ignore
        disabled: true, // 버튼/입력필드 속성
        className: `${(children as React.ReactElement).props.className || ''} opacity-50 pointer-events-none`.trim()
      })
    : (
      <span aria-disabled="true" tabIndex={-1} className="opacity-50 pointer-events-none inline-block">
        {children}
      </span>
    );

  return (
    <div className="relative inline-flex items-center justify-center group" title={t('권한이 없습니다')}>
      {content}
      {showLockIcon && (
        <div className="absolute inset-0 flex items-center justify-center z-10">
          <div className="bg-neutral-800/80 p-1.5 rounded-full shadow-sm">
            <Lock className="w-4 h-4 text-white" />
          </div>
        </div>
      )}
    </div>
  )
}
