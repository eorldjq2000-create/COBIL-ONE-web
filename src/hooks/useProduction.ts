"use client";

import React, { useState, useEffect, useMemo } from 'react';
import { toast } from 'sonner';
import { useSearchParams } from 'next/navigation';
import { useLocalizedRouter } from '@/hooks/useLocalizedRouter';
import { useAuth } from '@/contexts/AuthContext';
import { useFeatureFlags } from '@/contexts/FeatureFlagContext';
import { hasPermission, isCompanyWideScope } from '@/utils/permissions';
import { DEMO_BOMS } from '@/lib/demoData';
import dayjs from 'dayjs';
import { useBomManagement, BomFormType, BomMaterial } from './production/useBomManagement';
import { useProductionOrders, OrderFormType } from './production/useProductionOrders';
import { fetchProductionData } from './production/fetchProductionData';

export type { BomFormType, BomMaterial, OrderFormType };

export function useProduction() {
  const { appUser, currentViewBranchId } = useAuth();
  const { isDemoMode } = useFeatureFlags();
  const searchParams = useSearchParams();
  const router = useLocalizedRouter();

  const hasCustomPermission = hasPermission(appUser, 'canViewProduction', appUser?.companyDefaultWriteRank);
  const canWriteProduction = hasPermission(appUser, 'canWriteProduction', appUser?.companyDefaultWriteRank);
  const isDirectorOrAbove = isCompanyWideScope(appUser?.rank, appUser?.role);
  const myBranch = appUser?.branch || '본사';

  const tab = (searchParams.get('tab') as 'bom' | 'orders') || 'bom';
  const switchTab = (t: string) => router.push(`/production?tab=${t}`, { scroll: false });

  const [warehouses, setWarehouses] = useState<{ id: string; list_name: string; name?: string; branch_id?: string }[]>([]);
  const [snapshotData, setSnapshotData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  // 생산지시 현황 필터
  const [targetMonth, setTargetMonth] = useState(dayjs().format('YYYY-MM'));
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all');
  const [orderWarehouseFilter, setOrderWarehouseFilter] = useState<string>('all');
  const [expandedOrderSections, setExpandedOrderSections] = useState<Record<string, boolean>>({});

  const loadAll = async () => {
    if (!appUser?.company_code) return;
    setLoading(true);
    try {
      const data = await fetchProductionData({
        appUser,
        currentViewBranchId,
        targetMonth,
      });
      if (data) {
        setWarehouses(data.warehouses);
        bomMgmt.setBoms(data.boms);
        orderMgmt.setOrders(data.orders);
        setSnapshotData(data.snapshotData);
      }
    } catch (err) {
      console.error('Production loadAll error:', err);
      toast.error('생산 데이터 로드 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  const bomMgmt = useBomManagement(appUser, warehouses, loadAll);
  const orderMgmt = useProductionOrders(appUser, bomMgmt.boms, warehouses, undefined, isDemoMode, loadAll);

  useEffect(() => {
    if (appUser?.company_code) {
      loadAll();
    }
  }, [appUser?.company_code, appUser?.rank, appUser?.role, appUser?.branch, currentViewBranchId, targetMonth]);

  const handleBomMove = async (_bomId: string, _targetWarehouseIds: string[]) => {
    toast.info('BOM 창고 설정 변경 기능은 준비 중입니다.');
    bomMgmt.setShowMoveModal(null);
  };

  const handleBomAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    toast.info('BOM 등록 기능은 v2 자원 보강 준비 중입니다.');
    bomMgmt.setShowBomForm(false);
  };

  const handleOrderCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    toast.info('생산 지시 생성 기능은 v2 자원 보강 준비 중입니다.');
    orderMgmt.setShowOrderForm(false);
  };

  const handleOrderMove = async (_orderId: string, _targetWarehouseId: string) => {
    toast.info('생산 지시 창고 이동 기능은 준비 중입니다.');
    orderMgmt.setShowOrderMoveModal(null);
  };

  const handleStatusChange = async (_orderId: string, _newStatus: string) => {
    toast.info('생산 지시 상태 변경 기능은 준비 중입니다.');
  };

  const filteredBoms = useMemo(() => {
    let result = isDemoMode ? [...DEMO_BOMS, ...bomMgmt.boms] : bomMgmt.boms;
    if (bomMgmt.activeBomWarehouseTab !== 'all') {
      result = result.filter(
        (b) => b.warehouse_ids?.includes('ALL') || b.warehouse_ids?.includes(bomMgmt.activeBomWarehouseTab)
      );
    }
    if (bomMgmt.bomSearchQuery.trim() !== '') {
      const q = bomMgmt.bomSearchQuery.toLowerCase();
      result = result.filter(
        (b) =>
          (b.product_name || '').toLowerCase().includes(q) ||
          (b.product_code || '').toLowerCase().includes(q)
      );
    }
    return result;
  }, [bomMgmt.boms, bomMgmt.activeBomWarehouseTab, bomMgmt.bomSearchQuery, isDemoMode]);

  return {
    appUser,
    tab,
    switchTab,
    boms: isDemoMode ? [...DEMO_BOMS, ...bomMgmt.boms] : bomMgmt.boms,
    orders: orderMgmt.orders,
    warehouses,
    loading: isDemoMode ? false : loading,

    showBomForm: bomMgmt.showBomForm,
    setShowBomForm: bomMgmt.setShowBomForm,
    showOrderForm: orderMgmt.showOrderForm,
    setShowOrderForm: orderMgmt.setShowOrderForm,
    openOrderFormModal: orderMgmt.openOrderFormModal,
    processingOrderId: orderMgmt.processingOrderId,
    showMoveModal: bomMgmt.showMoveModal,
    setShowMoveModal: bomMgmt.setShowMoveModal,
    moveModalSelectedIds: bomMgmt.moveModalSelectedIds,
    setMoveModalSelectedIds: bomMgmt.setMoveModalSelectedIds,
    showOrderMoveModal: orderMgmt.showOrderMoveModal,
    setShowOrderMoveModal: orderMgmt.setShowOrderMoveModal,
    expandedBom: bomMgmt.expandedBom,
    setExpandedBom: bomMgmt.setExpandedBom,
    activeBomWarehouseTab: bomMgmt.activeBomWarehouseTab,
    setActiveBomWarehouseTab: bomMgmt.setActiveBomWarehouseTab,
    bomSearchQuery: bomMgmt.bomSearchQuery,
    setBomSearchQuery: bomMgmt.setBomSearchQuery,
    targetMonth,
    setTargetMonth,
    orderStatusFilter,
    setOrderStatusFilter,
    orderWarehouseFilter,
    setOrderWarehouseFilter,
    expandedOrderSections,
    setExpandedOrderSections,
    bomForm: bomMgmt.bomForm,
    setBomForm: bomMgmt.setBomForm,
    orderForm: orderMgmt.orderForm,
    setOrderForm: orderMgmt.setOrderForm,
    hasCustomPermission,
    canWriteProduction,
    isDirectorOrAbove,
    handleBomAdd,
    handleOrderCreate,
    handleBomMove,
    handleOrderMove,
    handleStatusChange,
    handleProductionExcelUpload: orderMgmt.handleProductionExcelUpload,
    loadAll,
    downloadOrdersExcel: orderMgmt.downloadOrdersExcel,
    filteredBoms,
    myBranch,
    snapshotData,
  };
}
