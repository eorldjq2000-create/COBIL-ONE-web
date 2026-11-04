"use client"

import { useState, useEffect, useDeferredValue } from 'react'
import { db } from '@/lib/firebase'
import { collection, onSnapshot } from 'firebase/firestore'
import { useAuth } from '@/contexts/AuthContext'
import { filterCompanies, sortCompanies, formatCompanyDate } from './companiesFilter'
import { updateCompanyApi, updateUserApi, renameCompanyApi, exportCompaniesCsv } from './companiesActions'

export function useCompanies() {
  const [companies, setCompanies] = useState<any[]>([])
  const [allUsers, setAllUsers] = useState<any[]>([])
  const [filteredCompanies, setFilteredCompanies] = useState<any[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const { appUser } = useAuth()

  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false)
  const [adjustTarget, setAdjustTarget] = useState<any>(null)

  const [searchTerm, setSearchTerm] = useState('')
  const [filterPremium, setFilterPremium] = useState(false)
  const [filterExpiring, setFilterExpiring] = useState(false)
  const [filterExpired, setFilterExpired] = useState(false)

  const [sortField, setSortField] = useState<string>("created_at")
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc")

  useEffect(() => {
    setIsLoading(true)
    const unsubscribeCompanies = onSnapshot(collection(db, 'Companies'), (snapshot) => {
      const fetchedCompanies: any[] = []
      snapshot.forEach((docSnap) => {
        const data = docSnap.data()
        if (data.planType !== 'PERSONAL' && data.status !== 'DELETED') {
          fetchedCompanies.push({ id: docSnap.id, ...data })
        }
      })
      fetchedCompanies.sort((a, b) => (b.created_at?.seconds || 0) - (a.created_at?.seconds || 0))
      setCompanies(fetchedCompanies)
      setIsLoading(false)
    }, (error) => {
      console.error('Failed to fetch companies', error)
      setIsLoading(false)
    })

    const unsubscribeUsers = onSnapshot(collection(db, 'Users'), (snapshot) => {
      const fetchedUsers: any[] = []
      snapshot.forEach(docSnap => fetchedUsers.push({ id: docSnap.id, ...docSnap.data() }))
      setAllUsers(fetchedUsers)
    })

    return () => {
      unsubscribeCompanies()
      unsubscribeUsers()
    }
  }, [])

  const deferredSearchTerm = useDeferredValue(searchTerm)

  useEffect(() => {
    setFilteredCompanies(filterCompanies(companies, deferredSearchTerm, filterPremium, filterExpiring, filterExpired))
  }, [companies, deferredSearchTerm, filterPremium, filterExpiring, filterExpired])

  const handleSort = (field: string) => {
    if (sortField === field) {
      setSortDirection(sortDirection === "asc" ? "desc" : "asc")
    } else {
      setSortField(field)
      setSortDirection("asc")
    }
  }

  const sortedCompanies = sortCompanies(filteredCompanies, sortField, sortDirection, allUsers)

  const handleOpenAdjustModal = (company: any, e: React.MouseEvent) => {
    e.stopPropagation()
    setAdjustTarget(company)
    setIsAdjustModalOpen(true)
  }

  return {
    companies,
    allUsers,
    filteredCompanies,
    isLoading,
    expandedId,
    setExpandedId,
    appUser,
    isAdjustModalOpen,
    setIsAdjustModalOpen,
    adjustTarget,
    setAdjustTarget,
    searchTerm,
    setSearchTerm,
    filterPremium,
    setFilterPremium,
    filterExpiring,
    setFilterExpiring,
    filterExpired,
    setFilterExpired,
    sortField,
    sortDirection,
    handleSort,
    sortedCompanies,
    handleUpdateCompany: updateCompanyApi,
    handleUpdateUser: updateUserApi,
    handleOpenAdjustModal,
    handleEditCompanyName: (e: React.MouseEvent, c: any) => { e.stopPropagation(); renameCompanyApi(c); },
    handleExportCsv: () => exportCompaniesCsv(filteredCompanies),
    formatDate: formatCompanyDate
  }
}
