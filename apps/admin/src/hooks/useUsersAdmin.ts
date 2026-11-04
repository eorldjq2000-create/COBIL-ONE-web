"use client"

import { useState, useEffect, useDeferredValue } from 'react'
import { collection, onSnapshot } from 'firebase/firestore'
import { db, auth } from '@/lib/firebase'
import { toast } from 'sonner'
import { SubscriptionTargetData } from '@/components/SubscriptionAdjustModal'

export interface AdminUserItem extends SubscriptionTargetData {
  id: string;
  email?: string;
  user_name?: string;
  role?: string;
  rank?: string | null;
  planType?: string;
  subscriptionStatus?: string | null;
  subscription_status?: string | null;
  billingCycle?: string | null;
  is_blocked?: boolean;
  permission_level?: number;
  marketing_consent?: boolean;
  joined_at?: { seconds: number; nanoseconds?: number };
  created_at?: { seconds: number; nanoseconds?: number };
  company_code?: string;
  company_name?: string;
  maxStaff?: number;
  maxUsers?: number;
  serviceCredits?: number;
  branch?: string | null;
  branch_uid?: string | null;
  allowed_branch_uids?: string[];
}

export function useUsersAdmin() {
  const [users, setUsers] = useState<AdminUserItem[]>([])
  const [filteredUsers, setFilteredUsers] = useState<AdminUserItem[]>([])
  const [isLoading, setIsLoading] = useState(true)

  const [searchTerm, setSearchTerm] = useState('')
  const [filterPremium, setFilterPremium] = useState(false)
  const [filterBlocked, setFilterBlocked] = useState(false)
  const [sortConfig, setSortConfig] = useState<{ key: string; direction: 'asc' | 'desc' } | null>({
    key: 'joined_at',
    direction: 'desc',
  })

  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false)
  const [adjustTarget, setAdjustTarget] = useState<AdminUserItem | null>(null)

  useEffect(() => {
    setIsLoading(true)
    const unsubscribe = onSnapshot(
      collection(db, 'Users'),
      (snapshot) => {
        const fetchedUsers: AdminUserItem[] = []
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as Omit<AdminUserItem, 'id'>
          if (!data.company_code || data.planType === 'PERSONAL') {
            fetchedUsers.push({ id: docSnap.id, ...data })
          }
        })
        fetchedUsers.sort((a, b) => {
          const aTime = a.joined_at?.seconds || a.created_at?.seconds || 0
          const bTime = b.joined_at?.seconds || b.created_at?.seconds || 0
          return bTime - aTime
        })
        setUsers(fetchedUsers)
        setIsLoading(false)
      },
      (error) => {
        console.error('Failed to fetch users', error)
        toast.error('사용자 목록을 불러오는데 실패했습니다.')
        setIsLoading(false)
      }
    )

    return () => unsubscribe()
  }, [])

  const deferredSearchTerm = useDeferredValue(searchTerm)

  useEffect(() => {
    let result = [...users]

    if (deferredSearchTerm) {
      result = result.filter(
        (u) =>
          u.email?.toLowerCase().includes(deferredSearchTerm.toLowerCase()) ||
          u.id.includes(deferredSearchTerm) ||
          u.user_name?.toLowerCase().includes(deferredSearchTerm.toLowerCase())
      )
    }

    if (filterPremium) {
      result = result.filter((u) => u.subscriptionStatus === 'ACTIVE')
    }

    if (filterBlocked) {
      result = result.filter((u) => u.is_blocked === true)
    }

    if (sortConfig) {
      result.sort((a, b) => {
        let valA: string | number = ''
        let valB: string | number = ''
        if (sortConfig.key === 'joined_at') {
          valA = a.joined_at?.seconds || a.created_at?.seconds || 0
          valB = b.joined_at?.seconds || b.created_at?.seconds || 0
        } else if (sortConfig.key === 'name') {
          valA = (a.user_name || '').toLowerCase()
          valB = (b.user_name || '').toLowerCase()
        } else if (sortConfig.key === 'plan') {
          valA = a.planType || 'FREE'
          valB = b.planType || 'FREE'
        } else if (sortConfig.key === 'role') {
          valA = a.role || 'user'
          valB = b.role || 'user'
        }

        if (valA < valB) return sortConfig.direction === 'asc' ? -1 : 1
        if (valA > valB) return sortConfig.direction === 'asc' ? 1 : -1
        return 0
      })
    }

    setFilteredUsers(result)
  }, [users, deferredSearchTerm, filterPremium, filterBlocked, sortConfig])

  const handleSort = (key: string) => {
    let direction: 'asc' | 'desc' = 'asc'
    if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc'
    }
    setSortConfig({ key, direction })
  }

  const handleUpdateUser = async (uid: string, updates: Partial<AdminUserItem>, token?: string) => {
    try {
      const idToken = token || (await auth.currentUser?.getIdToken())
      const response = await fetch(`/api/admin/users/${uid}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify(updates),
      })

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}))
        throw new Error(errData.error || '회원 정보 업데이트 실패')
      }

      toast.success('회원 정보가 업데이트 되었습니다.')
    } catch (error: unknown) {
      console.error('Update failed', error)
      const msg = error instanceof Error ? error.message : '오류가 발생했습니다.'
      toast.error(msg)
    }
  }

  return {
    users,
    filteredUsers,
    isLoading,
    searchTerm,
    setSearchTerm,
    filterPremium,
    setFilterPremium,
    filterBlocked,
    setFilterBlocked,
    sortConfig,
    setSortConfig,
    isAdjustModalOpen,
    setIsAdjustModalOpen,
    adjustTarget,
    setAdjustTarget,
    handleSort,
    handleUpdateUser,
  }
}
