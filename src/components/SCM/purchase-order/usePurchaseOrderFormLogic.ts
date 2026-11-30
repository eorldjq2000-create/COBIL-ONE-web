"use client";

import { useState, useEffect, useRef } from "react";
import { Client, POItem, ApprovalStep } from "@/hooks/usePurchaseOrders";
import { useAuth } from "@/contexts/AuthContext";
import { RankWeight, type RankType } from "@/constants/rankWeight";
import type { Item } from "@/hooks/useItemTable";
import { usePOCreditRisk } from "./usePOCreditRisk";
import { apiFetch } from "@/lib/apiClient";
import { v2Fetch } from "@/lib/v2/client";
import { findContractPrice } from "@/lib/scm/priceMasterEngine";
import { toVendorContracts } from "@/lib/scm/priceRuleContracts";

interface UsePurchaseOrderFormLogicProps {
  suppliers: Client[];
  onCreate?: (supplierId: string, requestDate: string, memo: string, items: POItem[], approvalLine: ApprovalStep[]) => Promise<boolean>;
  onClose: () => void;
}

export function usePurchaseOrderFormLogic({ suppliers, onCreate, onClose }: UsePurchaseOrderFormLogicProps) {
  const { appUser } = useAuth();
  const [selectedSupplierId, setSelectedSupplierId] = useState("");
  const [requestDate, setRequestDate] = useState("");
  const [memo, setMemo] = useState("");
  const [items, setItems] = useState<POItem[]>([{ item_name: "", sku_code: "", qty: 1, unit_price: 0 }]);
  const [submitting, setSubmitting] = useState(false);
  const [availableStaff, setAvailableStaff] = useState<any[]>([]);
  const [selectedApproverIds, setSelectedApproverIds] = useState<string[]>([]);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const availableSuppliers: Client[] = suppliers.length > 0 ? suppliers : [
    { id: "sup-default", client_name: "기본 공급처", biz_number: "123-45-67890" } as any
  ];

  const totalAmount = items.reduce((sum, item) => sum + item.qty * item.unit_price, 0);
  const creditRiskResult = usePOCreditRisk(selectedSupplierId, availableSuppliers, totalAmount);
  const idemRef = useRef<{ sig: string; key: string } | null>(null);

  const userCompanyCode = appUser?.company_code, userCompanyId = appUser?.company_id;
  const userUid = appUser?.uid, userRank = appUser?.rank, userBranch = appUser?.branch, userRole = appUser?.role;

  useEffect(() => {
    if (!userCompanyCode && !userCompanyId) return;
    const fetchStaff = async () => {
      try {
        const companyId = userCompanyId || userCompanyCode;
        const res = await apiFetch("/api/v2/hr/employees", {
          headers: companyId ? { "x-company-id": companyId } : undefined,
        });
        if (!res.ok) return;
        const data = await res.json();
        const rawList = Array.isArray(data) ? data : (data?.rows || data?.employees || []);
        const staff = rawList.map((s: any) => ({
          id: s.id || s.employee_no || s.member_id,
          user_name: s.name || s.user_name || s.employee_no || "이름 없음",
          rank: s.rank || s.position || "사원",
          branch: s.branch_id || s.branch || "",
          role: s.role || "staff",
        })).filter((s: any) => {
          if (s.id === userUid) return false;
          const staffRank = (s.rank as RankType) || "사원", uRank = (userRank as RankType) || "사원";
          const isHQ = (RankWeight[staffRank] ?? 10) >= 50 || s.role === "master";
          const isSameBranch = s.branch === userBranch && (RankWeight[staffRank] ?? 10) >= (RankWeight[uRank] ?? 10);
          return isHQ || isSameBranch;
        });
        setAvailableStaff(staff);
      } catch (err) {
        console.error("Staff fetch error", err);
      }
    };
    fetchStaff();
  }, [userCompanyCode, userCompanyId, userUid, userRank, userBranch, userRole]);

  const handleItemChange = (index: number, field: keyof POItem, value: string | number) => {
    const updated = [...items];
    updated[index] = { ...updated[index], [field]: value };
    setItems(updated);
  };

  const handleAddItem = () => {
    setItems([...items, { item_name: "", sku_code: "", qty: 1, unit_price: 0 }]);
  };

  const handleRemoveItem = (index: number) => {
    if (items.length <= 1) return;
    setItems(items.filter((_, i) => i !== index));
  };

  const handleSelectPredefinedItem = (index: number, item: Item) => {
    const updated = [...items];
    updated[index] = { ...updated[index], item_id: item.item_id, item_name: item.item_name, sku_code: item.sku_code || "", unit_price: item.price || 0 };
    setItems(updated);

    if (selectedSupplierId && item.item_id) {
      Promise.all([
        apiFetch("/api/v2/r/price-rules?item_id=" + encodeURIComponent(item.item_id) + "&limit=200").then((res) => (res.ok ? res.json() : null)),
        apiFetch("/api/v2/r/price-lists?status=ACTIVE&limit=200").then((res) => (res.ok ? res.json() : null)),
      ])
        .then(([rules, lists]) => {
          const contract = findContractPrice(toVendorContracts(rules?.rows || [], lists?.rows || []), selectedSupplierId, item.item_id);
          if (contract) {
            setItems((prev) => {
              const target = prev[index];
              if (!target || target.item_name !== item.item_name) return prev;
              const next = [...prev];
              next[index] = { ...target, unit_price: contract.contract_unit_price };
              return next;
            });
          }
        }).catch(() => {});
    }
  };

  const handleApproverSelect = (uid: string) => {
    if (!uid || selectedApproverIds.includes(uid)) return;
    const newIds = [...selectedApproverIds, uid].sort((a, b) => {
      const staffA = availableStaff.find((s) => s.id === a), staffB = availableStaff.find((s) => s.id === b);
      return (RankWeight[(staffA?.rank as RankType) || "사원"] ?? 10) - (RankWeight[(staffB?.rank as RankType) || "사원"] ?? 10);
    });
    setSelectedApproverIds(newIds);
  };

  const handleRemoveApprover = (uid: string) => {
    setSelectedApproverIds((prev) => prev.filter((id) => id !== uid));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const supplierId = selectedSupplierId || suppliers[0]?.id || "";
    if (!supplierId) { setErrorMessage("공급사를 선택해주세요."); return; }
    if (items.some((item) => Number(item.qty) <= 0)) { setErrorMessage("수량은 1개 이상이어야 합니다."); return; }
    setErrorMessage(null);
    if (creditRiskResult && !creditRiskResult.isAllowed) { alert(creditRiskResult.message); return; }
    setSubmitting(true);
    let success = false;
    try {
      const approvalLine: ApprovalStep[] = selectedApproverIds.map((uid) => {
        const s = availableStaff.find((x) => x.id === uid);
        return { uid: s?.id || uid, name: s?.user_name || "이름 없음", rank: s?.rank || "사원", status: "PENDING" };
      });
      if (onCreate) {
        success = await onCreate(supplierId, requestDate, memo, items, approvalLine);
        if (success) setSuccessMessage("발주서가 성공적으로 등록되었습니다.");
      } else {
        const companyId = userCompanyId || userCompanyCode;
        const orderDate = requestDate || new Date().toISOString().slice(0, 10);
        const mappedLines = items.map((item) => {
          const q = Number(item.qty || 0), p = Number(item.unit_price || 0);
          const sAmt = Math.floor(q * p), tAmt = Math.floor(sAmt * 0.1);
          return { item_id: item.item_id || item.sku_code || item.item_name || "ITEM-DEFAULT", quantity: q, unit_price: p, supply_amount_krw: sAmt, tax_amount_krw: tAmt };
        });
        const supply = mappedLines.reduce((acc, i) => acc + i.supply_amount_krw, 0);
        const tax = mappedLines.reduce((acc, i) => acc + i.tax_amount_krw, 0);
        const bodyStr = JSON.stringify({
          header: {
            supplier_id: supplierId, order_date: orderDate, expected_receipt_date: orderDate,
            supply_amount_krw: supply, tax_amount_krw: tax, total_amount_krw: supply + tax,
          },
          lines: mappedLines,
        });
        const path = "/api/v2/d/purchase-orders";
        const sig = JSON.stringify(["POST", path, bodyStr]);
        if (!idemRef.current || idemRef.current.sig !== sig) idemRef.current = { sig, key: crypto.randomUUID() };
        const headers = { "Idempotency-Key": idemRef.current.key, ...(companyId ? { "x-company-id": companyId } : {}) };
        await v2Fetch(path, { method: "POST", companyId: companyId || undefined, headers, body: bodyStr });
        idemRef.current = null;
        success = true;
        setSuccessMessage("발주서가 성공적으로 등록되었습니다.");
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "발주서 등록에 실패했습니다.");
    } finally {
      setSubmitting(false);
    }
    if (success) onClose();
  };

  return {
    appUser, selectedSupplierId, setSelectedSupplierId, requestDate, setRequestDate, memo, setMemo,
    items, setItems, submitting, availableStaff, selectedApproverIds, totalAmount, creditRiskResult,
    availableSuppliers, errorMessage, successMessage,
    handleItemChange, handleAddItem, handleRemoveItem, handleSelectPredefinedItem,
    handleApproverSelect, handleRemoveApprover, handleSubmit,
  };
}
