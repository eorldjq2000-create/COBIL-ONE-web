import { useEffect, useMemo, useState } from 'react'
import { collection, onSnapshot } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { RankWeight } from '@/constants/rankWeight'
import { Department } from './types'

interface UseDepartmentsOptions {
  appUser: any
  companyBranches: string[]
}

export function useDepartments({ appUser, companyBranches }: UseDepartmentsOptions) {
  const [departments, setDepartments] = useState<Department[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const company_code = appUser?.company_code
  const uRank = (appUser?.rank as keyof typeof RankWeight) || '사원'
  const userRankWeight = RankWeight[uRank] ?? 0
  const isBranchManager = userRankWeight === RankWeight['지점장']
  const isDirectorOrAbove = userRankWeight >= RankWeight['이사'] || appUser?.role === 'master'

  useEffect(() => {
    if (!company_code) return

    setIsLoading(true)
    return onSnapshot(
      collection(db, 'Companies', company_code, 'Departments'),
      snapshot => {
        setDepartments(snapshot.docs.map(document => ({
          id: document.id,
          dept_name: document.data().dept_name || '',
          branch: document.data().branch || '',
          head_uid: document.data().head_uid || null,
          executive_uid: document.data().executive_uid || null,
          member_uids: document.data().member_uids || [],
          allowed_modules: document.data().allowed_modules || [],
          created_by: document.data().created_by,
          created_at: document.data().created_at,
        })))
        setIsLoading(false)
      },
      error => {
        console.error('Department snapshot error:', error)
        setIsLoading(false)
      }
    )
  }, [company_code])

  const displayedDepartments = useMemo(
    () => departments.filter(department => {
      if (isDirectorOrAbove) return true
      if (isBranchManager) return department.branch === appUser?.branch
      return true
    }),
    [appUser?.branch, departments, isBranchManager, isDirectorOrAbove]
  )
  const branchesForGroup = useMemo(
    () => isBranchManager
      ? [appUser?.branch || '본사']
      : Array.from(new Set([...companyBranches, ...departments.map(department => department.branch)])),
    [appUser?.branch, companyBranches, departments, isBranchManager]
  )

  return {
    branchesForGroup,
    departments,
    displayedDepartments,
    isBranchManager,
    isDirectorOrAbove,
    isLoading,
  }
}
