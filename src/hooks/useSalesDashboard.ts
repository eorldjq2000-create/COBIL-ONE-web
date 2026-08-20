import { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useAuth } from '@/contexts/AuthContext'
import { useFeatureFlags } from '@/contexts/FeatureFlagContext'
import { DEMO_COLLECTIONS, DEMO_SALES_ORDERS } from '@/lib/demoData'
import { useApiClient } from '@/lib/apiClient'
import { useClientReceivables } from './sales/useClientReceivables'
import { useSalesCatalogData } from './sales/useSalesCatalogData'
import { useSalesCollectionActions } from './sales/useSalesCollectionActions'
import { useSalesDashboardData } from './sales/useSalesDashboardData'
import { useSalesOrderActions } from './sales/useSalesOrderActions'

export function useSalesDashboard() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { appUser, currentViewBranchId } = useAuth()
  const apiFetch = useApiClient()
  const { isDemoMode } = useFeatureFlags()
  const tab = (searchParams.get('tab') as 'dashboard' | 'sales' | 'sales-reg' | 'orders' | 'order-approvals' | 'approved-orders' | 'collections') || 'sales'
  const switchTab = (nextTab: string) => router.push(`/sales?tab=${nextTab}`, { scroll: false })

  const hasCustomPermission = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.custom_permissions?.canViewSales !== false
  const canWrite = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.custom_permissions?.canWriteSales !== false
  const canApproveOrders = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.custom_permissions?.canApproveOrders === true
  const { inventoryAlarms, inventoryOrders, loading, loadSalesOrders, salesOrders } = useSalesDashboardData({
    appUser,
    currentViewBranchId,
  })
  const { allItems, clients, collections, loadCollections } = useSalesCatalogData({
    appUser,
    currentViewBranchId,
  })

  const [showForm, setShowForm] = useState(false)
  const [showCollectionForm, setShowCollectionForm] = useState(false)
  const [colForm, setColForm] = useState({ client: '', amount: '', date: new Date().toISOString().slice(0, 10), memo: '', method: '통장입금' })
  const [isSubmittingCollection, setIsSubmittingCollection] = useState(false)
  const [search, setSearch] = useState('')
  const [filterStatus, setFilterStatus] = useState<string>('ALL')
  const [form, setForm] = useState({ client: '', title: '', amount: '', memo: '', type: 'SALE' as 'SALE' | 'PURCHASE' })
  const [selectedItemKey, setSelectedItemKey] = useState('')
  const [orderQty, setOrderQty] = useState<number | ''>('')
  const [selectedClient, setSelectedClient] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [showOcrModal, setShowOcrModal] = useState(false)
  const [ocrImage, setOcrImage] = useState<string | null>(null)
  const [ocrText, setOcrText] = useState('')
  const [ocrLoading, setOcrLoading] = useState(false)
  const [ocrParsed, setOcrParsed] = useState({ client: '', title: '', amount: '', memo: '' })
  const [expandedBranches, setExpandedBranches] = useState<Record<string, boolean>>({})
  const toggleBranch = (branch: string) => setExpandedBranches(previous => ({ ...previous, [branch]: !previous[branch] }))

  const { handleCreateCollection, handleDeleteCollection } = useSalesCollectionActions({
    apiFetch,
    appUser,
    colForm,
    collections,
    loadCollections,
    setColForm,
    setIsSubmittingCollection,
    setShowCollectionForm,
  })
  const { handleCreateSalesOrder, handleDeleteSalesOrder } = useSalesOrderActions({
    apiFetch,
    appUser,
    form,
    loadSalesOrders,
    setForm,
    setIsSubmitting,
    setShowForm,
  })
  const clientReceivables = useClientReceivables({
    clients,
    collections,
    company_code: appUser?.company_code ?? undefined,
    isDemoMode,
    salesOrders,
  })

  return {
    tab,
    switchTab,
    salesOrders: isDemoMode ? [...DEMO_SALES_ORDERS, ...salesOrders] : salesOrders,
    inventoryOrders,
    inventoryAlarms,
    allItems,
    clients,
    collections: isDemoMode ? [...DEMO_COLLECTIONS, ...collections] : collections,
    loading,
    showForm,
    setShowForm,
    showCollectionForm,
    setShowCollectionForm,
    colForm,
    setColForm,
    isSubmittingCollection,
    search,
    setSearch,
    filterStatus,
    setFilterStatus,
    form,
    setForm,
    selectedItemKey,
    setSelectedItemKey,
    orderQty,
    setOrderQty,
    selectedClient,
    setSelectedClient,
    isSubmitting,
    showOcrModal,
    setShowOcrModal,
    ocrImage,
    setOcrImage,
    ocrText,
    setOcrText,
    ocrLoading,
    setOcrLoading,
    ocrParsed,
    setOcrParsed,
    expandedBranches,
    toggleBranch,
    hasCustomPermission,
    canWrite,
    canApproveOrders,
    clientReceivables,
    loadSalesOrders,
    handleCreateCollection,
    handleDeleteCollection,
    handleCreateSalesOrder,
    handleDeleteSalesOrder,
  }
}
