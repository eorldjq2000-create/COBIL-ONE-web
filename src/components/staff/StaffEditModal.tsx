import React, { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { StaffUser, PermTab } from "@/hooks/useStaffManagement"
import { X } from "lucide-react"
import { useApiClient } from "@/lib/apiClient"
import { RankPermissionMatrix as MatrixType } from "@/utils/permissions"
import { ModulesPermTab } from "./edit-modal/ModulesPermTab"
import { BranchesPermTab } from "./edit-modal/BranchesPermTab"
import { WritePermTab } from "./edit-modal/WritePermTab"
import { JoinDateField } from "./JoinDateField"
import type { PermissionsLoadState } from "@/hooks/staff-management/memberPermissionsApi"

interface StaffEditModalProps {
  selectedPermissionsUser: StaffUser | null
  setSelectedPermissionsUser: (user: StaffUser | null) => void
  customPermissions: any
  setCustomPermissions: React.Dispatch<React.SetStateAction<any>>
  permTab: PermTab
  setPermTab: (tab: PermTab) => void
  isUpdatingPermissions: boolean
  permissionsLoadState?: PermissionsLoadState
  handleSavePermissions: () => void
  companyBranches?: string[]
}

const TABS: { id: PermTab; label: string }[] = [
  { id: 'modules', label: 'ERP 모듈 권한' },
  { id: 'branches', label: '지점 열람 권한' },
  { id: 'write', label: '쓰기 권한' },
]

export function StaffEditModal({
  selectedPermissionsUser,
  setSelectedPermissionsUser,
  customPermissions,
  setCustomPermissions,
  permTab,
  setPermTab,
  isUpdatingPermissions,
  permissionsLoadState = "ready",
  handleSavePermissions,
  companyBranches = []
}: StaffEditModalProps) {
  const apiFetch = useApiClient()
  const [matrix, setMatrix] = useState<MatrixType | null>(null)
  const [isLoadingMatrix, setIsLoadingMatrix] = useState(false)

  useEffect(() => {
    if (!selectedPermissionsUser) return
    setIsLoadingMatrix(true)
    apiFetch("/api/settings/rank-permissions")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setMatrix(data.matrix ?? {})
      })
      .catch((err) => console.error("[StaffEditModal] matrix fetch error:", err))
      .finally(() => setIsLoadingMatrix(false))
  }, [selectedPermissionsUser, apiFetch])

  if (!selectedPermissionsUser) return null

  const userRank = selectedPermissionsUser.rank || "사원"

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl w-full max-w-lg shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        <div className="p-5 border-b border-gray-200 dark:border-neutral-800 flex justify-between items-center">
          <div>
            <h3 className="font-bold text-lg text-gray-900 dark:text-white">
              {selectedPermissionsUser.user_name} 님 커스텀 권한 설정
            </h3>
            <p className="text-xs text-gray-500 font-mono">
              {selectedPermissionsUser.email} ({userRank})
            </p>
          </div>
          <button
            onClick={() => setSelectedPermissionsUser(null)}
            className="p-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 rounded-full"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[65vh] overflow-y-auto">
          <JoinDateField
            targetUser={selectedPermissionsUser}
            onJoinDateUpdated={(newDate) => {
              if (selectedPermissionsUser) {
                (selectedPermissionsUser as any).join_date = newDate;
              }
            }}
          />

          <div className="flex border-b border-gray-200 dark:border-neutral-800 gap-2">
            {TABS.map(({ id, label }) => (
              <button
                key={id}
                onClick={() => setPermTab(id)}
                className={`py-2 px-4 text-xs font-bold border-b-2 transition-colors ${
                  permTab === id
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                    : 'border-transparent text-gray-400 hover:text-gray-600'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {permTab === 'modules' && (
            <ModulesPermTab
              customPermissions={customPermissions}
              setCustomPermissions={setCustomPermissions}
            />
          )}

          {permTab === 'branches' && (
            <BranchesPermTab
              companyBranches={companyBranches}
              customPermissions={customPermissions}
              setCustomPermissions={setCustomPermissions}
            />
          )}

          {permTab === 'write' && (
            <WritePermTab
              isLoadingMatrix={isLoadingMatrix}
              matrix={matrix}
              userRank={userRank}
              customPermissions={customPermissions}
              setCustomPermissions={setCustomPermissions}
            />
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
            disabled={isUpdatingPermissions || permissionsLoadState !== "ready"}
            className="px-4 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl transition-colors shadow-md shadow-indigo-500/20"
          >
            {isUpdatingPermissions
              ? "저장 중..."
              : permissionsLoadState === "loading"
                ? "권한 불러오는 중..."
                : permissionsLoadState === "error"
                  ? "권한 불러오기 실패"
                  : "설정 저장"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
