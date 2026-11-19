import { useEffect, useMemo, useState } from 'react'
import { RankWeight } from '@/constants/rankWeight'
import { Department } from './types'

interface UseDepartmentsOptions {
  appUser: any
  companyBranches: string[]
  apiFetch?: (url: string, options?: RequestInit) => Promise<Response>
}

export function useDepartments({ appUser, companyBranches, apiFetch }: UseDepartmentsOptions) {
  const [departments, setDepartments] = useState<Department[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const company_code = appUser?.company_code
  const uRank = (appUser?.rank as keyof typeof RankWeight) || '사원'
  const userRankWeight = RankWeight[uRank] ?? 0
  const isBranchManager = userRankWeight === RankWeight['지점장']
  const isDirectorOrAbove = userRankWeight >= RankWeight['이사'] || appUser?.role === 'master'

  useEffect(() => {
    if (!company_code) return

    let cancelled = false
    setIsLoading(true)
    const fetchDepartments = async () => {
      try {
        const fetcher = apiFetch || (typeof window !== 'undefined' ? window.fetch.bind(window) : fetch)
        const res = await fetcher('/api/v2/r/departments?limit=200')
        if (res.ok) {
          const data = await res.json()
          if (!cancelled) {
            const list = (data.rows || []).map((document: any) => ({
              id: document.id,
              dept_name: document.dept_name || document.name || '',
              branch: document.branch || '',
              head_uid: document.head_member_id || document.head_uid || null,
              executive_uid: document.executive_uid || null,
              member_uids: document.member_uids || [],
              allowed_modules: document.allowed_modules || [],
              created_by: document.created_by,
              created_at: document.created_at,
              row_version: document.row_version,
            }))
            setDepartments(list)
          }
        }
      } catch (error) {
        console.error('Department load error:', error)
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }
    fetchDepartments()
    return () => {
      cancelled = true
    }
  }, [company_code, apiFetch])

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
