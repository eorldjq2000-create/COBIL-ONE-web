"use client"

import React from "react"
import { StaffUser, PermTab } from "@/hooks/useStaffManagement"
import { X } from "lucide-react"

interface StaffEditModalProps {
  selectedPermissionsUser: StaffUser | null
  setSelectedPermissionsUser: (user: StaffUser | null) => void
  customPermissions: any
  setCustomPermissions: React.Dispatch<React.SetStateAction<any>>
  permTab: PermTab
  setPermTab: (tab: PermTab) => void
  isUpdatingPermissions: boolean
  handleSavePermissions: () => void
}

export function StaffEditModal({
  selectedPermissionsUser,
  setSelectedPermissionsUser,
  customPermissions,
  setCustomPermissions,
  permTab,
  setPermTab,
  isUpdatingPermissions,
  handleSavePermissions
}: StaffEditModalProps) {
  if (!selectedPermissionsUser) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl w-full max-w-lg shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        <div className="p-5 border-b border-gray-200 dark:border-neutral-800 flex justify-between items-center">
          <div>
            <h3 className="font-bold text-lg text-gray-900 dark:text-white">
              {selectedPermissionsUser.user_name} 님 커스텀 권한 설정
            </h3>
            <p className="text-xs text-gray-500 font-mono">{selectedPermissionsUser.email}</p>
          </div>
          <button
            onClick={() => setSelectedPermissionsUser(null)}
            className="p-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 rounded-full"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[65vh] overflow-y-auto">
          <div className="flex border-b border-gray-200 dark:border-neutral-800 gap-2">
            {(['modules', 'branches'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setPermTab(tab as unknown as PermTab)}
                className={`py-2 px-4 text-xs font-bold border-b-2 transition-colors ${
                  (permTab as string) === tab
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                    : 'border-transparent text-gray-400 hover:text-gray-600'
                }`}
              >
                {tab === 'modules' ? 'ERP 모듈 권한' : '지점 열람 권한'}
              </button>
            ))}
          </div>

          {(permTab as string) === 'modules' ? (
            <div className="space-y-3">
              {[
                { key: 'canViewDashboard', label: '대시보드 열람' },
                { key: 'canViewScm', label: 'SCM / 자재 재고 관리' },
                { key: 'canViewProduction', label: '생산 / BOM 관리' },
                { key: 'canViewHr', label: 'HR / 인사 관리' },
                { key: 'canViewFinance', label: '재무 / 회계 관리' },
                { key: 'canViewSales', label: '영업 / 주문 관리' },
                { key: 'canViewLogistics', label: '물류 / 배송 관리' },
                { key: 'canViewCollaboration', label: '협업 / 메신저' }
              ].map(({ key, label }) => (
                <label key={key} className="flex items-center justify-between p-3 bg-gray-50 dark:bg-neutral-800/50 rounded-xl cursor-pointer hover:bg-gray-100 dark:hover:bg-neutral-800 transition-colors">
                  <span className="text-sm font-semibold text-gray-700 dark:text-gray-300">{label}</span>
                  <input
                    type="checkbox"
                    checked={customPermissions?.[key] !== false}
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
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-gray-500">열람 허용할 지점을 선택해주세요. (미선택 시 본인 지점만 열람 가능)</p>
              {['본사', '강남지점', '판교지점', '부산지점'].map((branch) => (
                <label key={branch} className="flex items-center justify-between p-3 bg-gray-50 dark:bg-neutral-800/50 rounded-xl cursor-pointer hover:bg-gray-100 dark:hover:bg-neutral-800 transition-colors">
                  <span className="text-sm font-semibold text-gray-700 dark:text-gray-300">{branch}</span>
                  <input
                    type="checkbox"
                    checked={customPermissions?.allowedBranches?.includes(branch) || false}
                    onChange={(e) => {
                      const current = customPermissions?.allowedBranches || []
                      const updated = e.target.checked
                        ? [...current, branch]
                        : current.filter((b: string) => b !== branch)
                      setCustomPermissions((prev: any) => ({
                        ...prev,
                        allowedBranches: updated
                      }))
                    }}
                    className="w-4 h-4 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500 cursor-pointer"
                  />
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="p-4 border-t border-gray-200 dark:border-neutral-800 flex justify-end gap-2 bg-gray-50 dark:bg-neutral-900/50">
          <button
            onClick={() => setSelectedPermissionsUser(null)}
            className="px-4 py-2 text-xs font-bold text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-xl transition-colors"
          >
            취소
          </button>
          <button
            onClick={handleSavePermissions}
            disabled={isUpdatingPermissions}
            className="px-4 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl transition-colors shadow-md shadow-indigo-500/20"
          >
            {isUpdatingPermissions ? "저장 중..." : "설정 저장"}
          </button>
        </div>
      </div>
    </div>
  )
}
