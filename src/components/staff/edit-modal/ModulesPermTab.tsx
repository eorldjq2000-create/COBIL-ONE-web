import React from "react"

interface ModulesPermTabProps {
  customPermissions: any
  setCustomPermissions: React.Dispatch<React.SetStateAction<any>>
}

const MODULE_PERMISSIONS = [
  { key: 'canViewDashboard', label: '대시보드 열람' },
  { key: 'canViewScm', label: 'SCM / 자재 재고 관리' },
  { key: 'canViewProduction', label: '생산 / BOM 관리' },
  { key: 'canViewHr', label: 'HR / 인사 관리' },
  { key: 'canViewFinance', label: '재무 / 회계 관리' },
  { key: 'canViewSales', label: '영업 / 주문 관리' },
  { key: 'canViewLogistics', label: '물류 / 배송 관리' },
  { key: 'canViewCollaboration', label: '협업 / 메신저' },
  { key: 'canManageEmployeeId', label: '사번 관리 권한' },
  { key: 'canViewAllPayroll', label: '급여 전체 열람 권한 (경리팀 등)' },
  { key: 'canViewEvaluations', label: '인사평가 열람 권한' }
] as const

export function ModulesPermTab({
  customPermissions,
  setCustomPermissions
}: ModulesPermTabProps) {
  return (
    <div className="space-y-3">
      {MODULE_PERMISSIONS.map(({ key, label }) => (
        <label
          key={key}
          className="flex items-center justify-between p-3 bg-gray-50 dark:bg-neutral-800/50 rounded-xl cursor-pointer hover:bg-gray-100 dark:hover:bg-neutral-800 transition-colors"
        >
          <span className="text-sm font-semibold text-gray-700 dark:text-gray-300">{label}</span>
          <input
            type="checkbox"
            checked={
              key === 'canManageEmployeeId'
                ? customPermissions?.canManageEmployeeId === true
                : key === 'canViewAllPayroll'
                  ? customPermissions?.canViewAllPayroll === true
                  : key === 'canViewEvaluations'
                    ? customPermissions?.canViewEvaluations === true
                    : customPermissions?.[key] !== false
            }
            onChange={(e) =>
              setCustomPermissions((prev: any) => ({
                ...prev,
                [key]: e.target.checked
              }))
            }
            className="w-4 h-4 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500 cursor-pointer"
          />
        </label>
      ))}
    </div>
  )
}
