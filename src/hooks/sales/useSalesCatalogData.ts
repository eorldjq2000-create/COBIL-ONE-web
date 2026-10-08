import { useCallback, useEffect, useState } from 'react'
import { collection, getDocs, onSnapshot, query, where, limit } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { getViewableBranchSet, isCompanyWideScope } from '@/utils/permissions'
import { isHqBranch } from '@/lib/branch/isHqBranch'
import { getScopedDocs, subscribeScoped, getClientBranchScope } from '@/lib/branch/clientScope'

interface UseSalesCatalogDataOptions {
  appUser: any
  currentViewBranchId: string | null | undefined
}

export function useSalesCatalogData({ appUser, currentViewBranchId }: UseSalesCatalogDataOptions) {
  const [allItems, setAllItems] = useState<any[]>([])
  const [clients, setClients] = useState<any[]>([])
  const [collections, setCollections] = useState<any[]>([])

  const loadCollections = useCallback(() => {
    if (!appUser?.company_code) return () => {}

    const kstDate = new Date(Date.now() + 9 * 60 * 60 * 1000)
    const startDate = `${kstDate.getUTCFullYear()}-${String(kstDate.getUTCMonth() + 1).padStart(2, '0')}-01`
    return subscribeScoped(
      query(
        collection(db, 'Companies', appUser.company_code, 'Collections'),
        where('date', '>=', startDate)
      ),
      snapshot => {
        const collectionData = snapshot.docs.map(document => ({ id: document.id, ...document.data() }))
        collectionData.sort((left: any, right: any) => (right.date || '').localeCompare(left.date || ''))
        setCollections(collectionData)
      },
      error => {
        console.error('Failed to load collections', error)
      }
    )
  }, [appUser?.company_code])

  useEffect(() => {
    if (!appUser?.company_code) return

    const unsubscribeClients = onSnapshot(
      query(collection(db, 'Companies', appUser.company_code, 'Clients'), limit(100)),
      snapshot => {
        setClients(snapshot.docs.map(document => ({
          id: document.id,
          name: document.data().client_name,
          email: document.data().email,
        })))
      },
      error => {
        console.error('Failed to load clients', error)
      }
    )

    const loadItems = async () => {
      try {
        const listsSnapshot = await getScopedDocs(
          query(
            collection(db, 'Companies', appUser.company_code, 'Inventory_Lists'),
            where('is_deleted', '==', false)
          )
        )
        let listDocuments = listsSnapshot.docs
        const isScoped = getClientBranchScope() !== 'ALL'

        if (!isScoped) {
          const isCompanyWide = isCompanyWideScope(appUser?.rank, appUser?.role)
          const isHeadquartersView =
            !currentViewBranchId || currentViewBranchId === 'ALL' || isHqBranch(currentViewBranchId)

          if (!isCompanyWide || !isHeadquartersView) {
            if (isCompanyWide) {
              listDocuments = listDocuments.filter(document => {
                const branchId = document.data().branch_id || '공통'
                return branchId === '공통' || branchId === currentViewBranchId
              })
            } else {
              const viewableBranches = getViewableBranchSet(
                appUser?.rank,
                appUser?.role,
                appUser?.branch,
                appUser?.custom_permissions?.allowedBranches
              )
              listDocuments = listDocuments.filter(document => {
                const branchId = document.data().branch_id || '공통'
                return branchId === '공통' || (viewableBranches !== 'ALL' && viewableBranches.has(branchId))
              })
            }
          }
        }

        const getPriority = (branchId: string) => {
          if (branchId === '공통' || branchId === '공용') return 1
          if (isHqBranch(branchId)) return 2
          return 3
        }
        listDocuments.sort((left, right) => {
          const leftData = left.data()
          const rightData = right.data()
          const leftBranchId = leftData.branch_id || '공통'
          const rightBranchId = rightData.branch_id || '공통'
          const priorityDifference = getPriority(leftBranchId) - getPriority(rightBranchId)
          if (priorityDifference !== 0) return priorityDifference
          if (getPriority(leftBranchId) === 3 && leftBranchId !== rightBranchId) {
            return leftBranchId.localeCompare(rightBranchId)
          }
          return leftData.list_name.localeCompare(rightData.list_name)
        })

        const itemSnapshots = await Promise.all(
          listDocuments.map(document =>
            getDocs(collection(db, 'Companies', appUser.company_code, 'Lists', document.id, 'Items'))
          )
        )
        const items: any[] = []
        listDocuments.forEach((listDocument, index) => {
          const listData = listDocument.data()
          const displayName = `[${listData.branch_id || '공통'}] ${listData.list_name}`
          itemSnapshots[index].forEach(document => {
            items.push({
              id: document.id,
              list_id: listDocument.id,
              list_name: displayName,
              ...document.data(),
            })
          })
        })
        setAllItems(items)
      } catch (error) {
        console.error(error)
      }
    }

    void loadItems()
    return unsubscribeClients
  }, [appUser, currentViewBranchId])

  useEffect(() => {
    const unsubscribeCollections = loadCollections()
    return unsubscribeCollections
  }, [loadCollections])

  return { allItems, clients, collections, loadCollections }
}
