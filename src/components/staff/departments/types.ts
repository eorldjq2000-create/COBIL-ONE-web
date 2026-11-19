import type { StaffUser } from '@/hooks/useStaffManagement'

export interface Department {
  id: string
  dept_name: string
  branch: string
  head_uid: string | null
  executive_uid?: string | null
  member_uids: string[]
  allowed_modules?: string[]
  created_by?: string
  created_at?: string
  row_version?: number | string
}

export interface DepartmentFormValues {
  branch: string
  deptName: string
  headUid: string
  executiveUid: string
  allowedModules: string[]
}

export type DepartmentTranslator = (key: string) => string
export type DepartmentStaff = StaffUser
