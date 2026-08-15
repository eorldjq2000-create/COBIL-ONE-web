"use client";

import { useState } from "react";
import { usePermissionGuard } from "./ai-search/usePermissionGuard";
import { useDownloadTriggers } from "./ai-search/useDownloadTriggers";
import { exportWarehouseData, exportAllWarehousesData } from "./ai-search/downloadWarehouse";
import { exportExpensesData, exportJournalEntriesData } from "./ai-search/downloadFinance";
import { exportPayrollsData, exportAttendanceData, exportLeavesData } from "./ai-search/downloadHr";
import {
  exportSalesOrdersData,
  exportProductionOrdersData,
  exportBOMData,
  exportClientsData,
} from "./ai-search/downloadOperations";

export { usePermissionGuard, useDownloadTriggers };

// ─────────────────────────────────────────────
// 엑셀 다운로드 핸들러 훅 (10개 영역 통합)
// ─────────────────────────────────────────────
export function useAiSearchDownloads(appUser: any) {
  const [isExporting, setIsExporting] = useState<string | null>(null);
  const cc = appUser?.company_code;

  const handleDownloadWarehouse = async (listId: string, listName: string) => {
    if (!cc) return;
    await exportWarehouseData(cc, listId, listName, setIsExporting);
  };

  const handleDownloadAllWarehouses = async (targetLists: any[]) => {
    if (!cc) return;
    await exportAllWarehousesData(cc, targetLists, setIsExporting);
  };

  const handleDownloadExpenses = async () => {
    if (!cc) return;
    await exportExpensesData(cc, setIsExporting);
  };

  const handleDownloadJournalEntries = async (startM: number, endM: number) => {
    if (!cc) return;
    await exportJournalEntriesData(cc, startM, endM, setIsExporting);
  };

  const handleDownloadPayrolls = async (m: number) => {
    if (!cc) return;
    await exportPayrollsData(cc, m, setIsExporting);
  };

  const handleDownloadAttendance = async (m: number) => {
    if (!cc) return;
    await exportAttendanceData(cc, m, setIsExporting);
  };

  const handleDownloadLeaves = async () => {
    if (!cc) return;
    await exportLeavesData(cc, setIsExporting);
  };

  const handleDownloadSalesOrders = async () => {
    if (!cc) return;
    await exportSalesOrdersData(cc, setIsExporting);
  };

  const handleDownloadProductionOrders = async () => {
    if (!cc) return;
    await exportProductionOrdersData(cc, setIsExporting);
  };

  const handleDownloadBOM = async () => {
    if (!cc) return;
    await exportBOMData(cc, setIsExporting);
  };

  const handleDownloadClients = async () => {
    if (!cc) return;
    await exportClientsData(cc, setIsExporting);
  };

  return {
    isExporting,
    handleDownloadWarehouse,
    handleDownloadAllWarehouses,
    handleDownloadExpenses,
    handleDownloadJournalEntries,
    handleDownloadPayrolls,
    handleDownloadAttendance,
    handleDownloadLeaves,
    handleDownloadSalesOrders,
    handleDownloadProductionOrders,
    handleDownloadBOM,
    handleDownloadClients,
  };
}
