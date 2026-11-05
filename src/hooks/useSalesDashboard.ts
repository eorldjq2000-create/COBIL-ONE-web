import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useLocalizedRouter } from '@/hooks/useLocalizedRouter'
import { toKstDateString } from '@/lib/kst'
import { useAuth } from '@/contexts/AuthContext'
import { useFeatureFlags } from '@/contexts/FeatureFlagContext'
import { DEMO_COLLECTIONS, DEMO_SALES_ORDERS } from '@/lib/demoData'
import { useApiClient } from '@/lib/apiClient'
import { hasPermission } from '@/utils/permissions'
import { useClientReceivables } from './sales/useClientReceivables'
import { useSalesCatalogData } from './sales/useSalesCatalogData'
import { useSalesCollectionActions } from './sales/useSalesCollectionActions'
import { useSalesDashboardData } from './sales/useSalesDashboardData'
import { useSalesOrderActions } from './sales/useSalesOrderActions'

export function useSalesDashboard() {
  const router = useLocalizedRouter()
  const searchParams = useSearchParams()
  const { appUser, currentViewBranchId } = useAuth()
  const apiFetch = useApiClient()
  const { isDemoMode } = useFeatureFlags()
  const tab = (searchParams.get('tab') as
    | 'dashboard'
    | 'sales'
    | 'sales-reg'
    | 'orders'
    | 'order-approvals'
    | 'approved-orders'
    | 'collections') || 'sales'
  const switchTab = (nextTab: string) => router.push(`/sales?tab=${nextTab}`, { scroll: false })

  const hasCustomPermission = hasPermission(appUser, 'canViewSales')
  const canWrite = hasPermission(appUser, 'canWriteSales')
  const canApproveOrders = hasPermission(appUser, 'canApproveOrders')
  const { inventoryAlarms, inventoryOrders, loading, loadSalesOrders, salesOrders, salesOrdersTruncated } = useSalesDashboardData({
    appUser,
    currentViewBranchId,
  })
  const { allItems, clients, collections, loadCollections } = useSalesCatalogData({
    appUser,
    currentViewBranchId,
  })

  const [showForm, setShowForm] = useState(false)
  const [showCollectionForm, setShowCollectionForm] = useState(false)
  const [colForm, setColForm] = useState({
    client: '',
    client_id: '',
    amount: '',
    date: toKstDateString(),
    memo: '',
    method: '통장입금',
    is_fx: false,
    currency: 'USD',
    foreign_amount: '',
    booking_rate: '',
    settlement_rate: '',
  })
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
    company_code: appUser?.company_code ?? undefined,
    isDemoMode,
  })

  return {
    tab,
    switchTab,
    salesOrders: isDemoMode ? [...DEMO_SALES_ORDERS, ...salesOrders] : salesOrders,
    salesOrdersTruncated,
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
