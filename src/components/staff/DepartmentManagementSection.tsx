"use client"

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { useLanguage } from '@/contexts/LanguageContext'
import { useApiClient } from '@/lib/apiClient'
import type { StaffUser } from '@/hooks/useStaffManagement'
import { DepartmentFormModal } from './departments/DepartmentFormModal'
import { DepartmentList } from './departments/DepartmentList'
import { DepartmentMemberAssignment } from './departments/DepartmentMemberAssignment'
import { useDepartmentActions } from './departments/useDepartmentActions'
import { useDepartments } from './departments/useDepartments'
import type { Department, DepartmentFormValues } from './departments/types'

export type { Department } from './departments/types'

interface DepartmentManagementSectionProps {
  canManage: boolean
  companyBranches: string[]
  staff: StaffUser[]
  appUser: any
}

const emptyFormValues: DepartmentFormValues = {
  branch: '',
  deptName: '',
  headUid: '',
  executiveUid: '',
  allowedModules: [],
}

export default function DepartmentManagementSection({
  canManage,
  companyBranches,
  staff,
  appUser,
}: DepartmentManagementSectionProps) {
  const { t } = useLanguage()
  const apiFetch = useApiClient()
  const {
    branchesForGroup,
    departments,
    displayedDepartments,
    isBranchManager,
    isDirectorOrAbove,
    isLoading,
  } = useDepartments({ appUser, companyBranches })
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [editingDept, setEditingDept] = useState<Department | null>(null)
  const [selectedDeptForMembers, setSelectedDeptForMembers] = useState<Department | null>(null)
  const [formValues, setFormValues] = useState<DepartmentFormValues>(emptyFormValues)
  const [selectedMemberUids, setSelectedMemberUids] = useState<string[]>([])
  const [isSubmitting, setIsSubmitting] = useState(false)

  const setFormValue = <Key extends keyof DepartmentFormValues>(key: Key, value: DepartmentFormValues[Key]) => {
    setFormValues(previous => ({ ...previous, [key]: value }))
  }
  const toggleFormModule = (key: string) => {
    setFormValues(previous => ({
      ...previous,
      allowedModules: previous.allowedModules.includes(key)
        ? previous.allowedModules.filter(item => item !== key)
        : [...previous.allowedModules, key],
    }))
  }
  const handleOpenCreateModal = () => {
    setFormValues({
      ...emptyFormValues,
      branch: isBranchManager ? appUser?.branch || '본사' : companyBranches[0] || '본사',
    })
    setShowCreateModal(true)
  }
  const handleOpenEditModal = (department: Department) => {
    setEditingDept(department)
    setFormValues({
      branch: department.branch,
      deptName: department.dept_name,
      headUid: department.head_uid || '',
      executiveUid: department.executive_uid || '',
      allowedModules: department.allowed_modules || [],
    })
  }
  const handleOpenMemberAssign = (department: Department) => {
    setSelectedDeptForMembers(department)
    setSelectedMemberUids(department.member_uids || [])
  }
  const handleToggleMember = (uid: string) => {
    setSelectedMemberUids(previous => previous.includes(uid) ? previous.filter(id => id !== uid) : [...previous, uid])
  }
  const getStaffName = (uid: string | null) => {
    if (!uid) return t('미지정')
    const member = staff.find(item => item.uid === uid || item.member_id === uid)
    return member ? `${member.user_name} (${member.rank || '사원'})` : t('알 수 없음')
  }

  const {
    handleCreateDepartment,
    handleDeleteDepartment,
    handleSaveMembers,
    handleUpdateDepartment,
  } = useDepartmentActions({
    apiFetch,
    formValues,
    setEditingDept,
    setIsSubmitting,
    setSelectedDeptForMembers,
    setShowCreateModal,
    t,
  })

  if (isLoading) {
    return <div className="flex items-center justify-center py-8 text-neutral-400 gap-2"><Loader2 className="w-4 h-4 animate-spin" /><span className="text-sm">{t('부서 정보 로딩 중...')}</span></div>
  }

  if (selectedDeptForMembers) {
    return <DepartmentMemberAssignment
      departments={departments}
      department={selectedDeptForMembers}
      isSubmitting={isSubmitting}
      onBack={() => setSelectedDeptForMembers(null)}
      onSave={() => handleSaveMembers(selectedDeptForMembers, selectedMemberUids)}
      onToggleMember={handleToggleMember}
      selectedMemberUids={selectedMemberUids}
      staff={staff}
      t={t}
    />
  }

  return <>
    <DepartmentList
      branchesForGroup={branchesForGroup}
      canManage={canManage}
      displayedDepartments={displayedDepartments}
      getStaffName={getStaffName}
      isDirectorOrAbove={isDirectorOrAbove}
      onDelete={handleDeleteDepartment}
      onEdit={handleOpenEditModal}
      onManageMembers={handleOpenMemberAssign}
      onOpenCreate={handleOpenCreateModal}
      t={t}
    />
    {showCreateModal && <DepartmentFormModal
      appUser={appUser}
      companyBranches={companyBranches}
      formValues={formValues}
      isBranchManager={isBranchManager}
      isSubmitting={isSubmitting}
      mode="create"
      onChange={setFormValue}
      onClose={() => setShowCreateModal(false)}
      onSubmit={handleCreateDepartment}
      onToggleModule={toggleFormModule}
      staff={staff}
      t={t}
    />}
    {editingDept && <DepartmentFormModal
      appUser={appUser}
      companyBranches={companyBranches}
      department={editingDept}
      formValues={formValues}
      isBranchManager={isBranchManager}
      isSubmitting={isSubmitting}
      mode="edit"
      onChange={setFormValue}
      onClose={() => setEditingDept(null)}
      onSubmit={event => handleUpdateDepartment(event, editingDept)}
      onToggleModule={toggleFormModule}
      staff={staff}
      t={t}
    />}
  </>
}
