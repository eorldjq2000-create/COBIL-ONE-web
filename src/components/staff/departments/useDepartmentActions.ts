import type React from 'react'
import { toast } from 'sonner'
import { Department, DepartmentFormValues, DepartmentTranslator } from './types'

interface UseDepartmentActionsOptions {
  apiFetch: (url: string, options?: RequestInit) => Promise<Response>
  formValues: DepartmentFormValues
  setEditingDept: (department: Department | null) => void
  setIsSubmitting: (isSubmitting: boolean) => void
  setSelectedDeptForMembers: (department: Department | null) => void
  setShowCreateModal: (isOpen: boolean) => void
  t: DepartmentTranslator
}

export function useDepartmentActions({
  apiFetch,
  formValues,
  setEditingDept,
  setIsSubmitting,
  setSelectedDeptForMembers,
  setShowCreateModal,
  t,
}: UseDepartmentActionsOptions) {
  const submitDepartment = async (payload: Record<string, unknown>, successMessage: string) => {
    const response = await apiFetch('/api/hr/departments', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
    if (!response.ok) {
      const errorData = await response.json()
      throw new Error(errorData.error || '부서 처리 실패')
    }
    toast.success(t(successMessage))
  }

  const handleCreateDepartment = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!formValues.deptName.trim()) {
      toast.error(t('부서명을 입력하세요.'))
      return
    }

    setIsSubmitting(true)
    try {
      let res = await apiFetch('/api/v2/r/departments', {
        method: 'POST',
        body: JSON.stringify({
          dept_name: formValues.deptName,
          name: formValues.deptName,
          head_member_id: formValues.headUid || null,
        }),
      })
      if (!res.ok) {
        await submitDepartment({
          action: 'CREATE',
          dept_name: formValues.deptName,
          branch: formValues.branch,
          head_uid: formValues.headUid || null,
          executive_uid: formValues.executiveUid || null,
          allowed_modules: formValues.allowedModules,
        }, '부서가 성공적으로 생성되었습니다.')
      } else {
        toast.success(t('부서가 성공적으로 생성되었습니다.'))
      }
      setShowCreateModal(false)
    } catch (error: any) {
      toast.error(error.message || t('오류가 발생했습니다.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleUpdateDepartment = async (event: React.FormEvent, editingDept: Department | null) => {
    event.preventDefault()
    if (!editingDept) return
    if (!formValues.deptName.trim()) {
      toast.error(t('부서명을 입력하세요.'))
      return
    }

    setIsSubmitting(true)
    try {
      let res = await apiFetch(`/api/v2/r/departments/${editingDept.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: formValues.deptName,
          dept_name: formValues.deptName,
          head_member_id: formValues.headUid || null,
          row_version: (editingDept as any).row_version ?? 1,
        }),
      })
      if (!res.ok) {
        await submitDepartment({
          action: 'UPDATE',
          dept_id: editingDept.id,
          dept_name: formValues.deptName,
          head_uid: formValues.headUid || null,
          executive_uid: formValues.executiveUid || null,
          allowed_modules: formValues.allowedModules,
        }, '부서 정보가 수정되었습니다.')
      } else {
        toast.success(t('부서 정보가 수정되었습니다.'))
      }
      setEditingDept(null)
    } catch (error: any) {
      toast.error(error.message || t('오류가 발생했습니다.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleDeleteDepartment = async (department: Department) => {
    if (!confirm(t(`'${department.dept_name}' 부서를 정말 삭제하시겠습니까? 소속 직원들의 부서 지정도 함께 해제됩니다.`))) {
      return
    }

    try {
      let res = await apiFetch(`/api/v2/r/departments/${department.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: '부서 삭제' }),
      })
      if (!res.ok) {
        await submitDepartment({ action: 'DELETE', dept_id: department.id }, '부서가 삭제되었습니다.')
      } else {
        toast.success(t('부서가 삭제되었습니다.'))
      }
    } catch (error: any) {
      toast.error(error.message || t('오류가 발생했습니다.'))
    }
  }

  const handleSaveMembers = async (department: Department | null, memberUids: string[]) => {
    if (!department) return

    setIsSubmitting(true)
    try {
      await submitDepartment({
        action: 'ASSIGN_MEMBERS',
        dept_id: department.id,
        member_uids: memberUids,
      }, '부서 멤버 배정이 저장되었습니다.')
      setSelectedDeptForMembers(null)
    } catch (error: any) {
      toast.error(error.message || t('오류가 발생했습니다.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  return { handleCreateDepartment, handleDeleteDepartment, handleSaveMembers, handleUpdateDepartment }
}
