"use client";

import { useState, useEffect } from "react";
import { Client, POItem, ApprovalStep } from "@/hooks/usePurchaseOrders";
import { db } from "@/lib/firebase";
import { collection, query, where, getDocs } from "firebase/firestore";
import { useAuth } from "@/contexts/AuthContext";
import { RankWeight, type RankType } from "@/constants/rankWeight";
import type { Item } from "@/hooks/useItemTable";
import { usePOCreditRisk } from "./usePOCreditRisk";

interface UsePurchaseOrderFormLogicProps {
  suppliers: Client[];
  onCreate: (
    supplierId: string,
    requestDate: string,
    memo: string,
    items: POItem[],
    approvalLine: ApprovalStep[]
  ) => Promise<boolean>;
  onClose: () => void;
}

export function usePurchaseOrderFormLogic({
  suppliers,
  onCreate,
  onClose,
}: UsePurchaseOrderFormLogicProps) {
  const { appUser } = useAuth();
  const [selectedSupplierId, setSelectedSupplierId] = useState("");
  const [requestDate, setRequestDate] = useState("");
  const [memo, setMemo] = useState("");
  const [items, setItems] = useState<POItem[]>([
    { item_name: "", sku_code: "", qty: 1, unit_price: 0 },
  ]);
  const [submitting, setSubmitting] = useState(false);

  // Approval line state
  const [availableStaff, setAvailableStaff] = useState<any[]>([]);
  const [selectedApproverIds, setSelectedApproverIds] = useState<string[]>([]);

  const totalAmount = items.reduce(
    (sum, item) => sum + item.qty * item.unit_price,
    0
  );

  const creditRiskResult = usePOCreditRisk(
    selectedSupplierId,
    suppliers,
    totalAmount
  );

  useEffect(() => {
    if (!appUser?.company_code) return;
    const fetchStaff = async () => {
      try {
        const q = query(
          collection(db, "Users"),
          where("company_code", "==", appUser.company_code),
          where("is_approved", "==", true)
        );
        const snap = await getDocs(q);
        const staff = snap.docs
          .map((d: any) => ({ id: d.id, ...d.data() }))
          .filter((s: any) => {
            if (s.id === appUser.uid) return false;
            const staffRank = (s.rank as RankType) || "사원";
            const userRank = (appUser.rank as RankType) || "사원";
            const isHQAdmin =
              (RankWeight[staffRank] ?? 10) >= 50 || s.role === "master";
            const isSameBranchHigherRank =
              s.branch === appUser.branch &&
              (RankWeight[staffRank] ?? 10) >=
                (RankWeight[userRank] ?? 10);
            return isHQAdmin || isSameBranchHigherRank;
          });
        setAvailableStaff(staff);
      } catch (err) {
        console.error("Staff fetch error", err);
      }
    };
    fetchStaff();
  }, [appUser]);

  const handleItemChange = (
    index: number,
    field: keyof POItem,
    value: string | number
  ) => {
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
    updated[index] = {
      ...updated[index],
      item_name: item.item_name,
      sku_code: item.sku_code || "",
      unit_price: item.price || 0,
    };
    setItems(updated);
  };

  const handleApproverSelect = (uid: string) => {
    if (!uid) return;
    if (selectedApproverIds.includes(uid)) return;
    const newIds = [...selectedApproverIds, uid];
    newIds.sort((a, b) => {
      const staffA = availableStaff.find((s) => s.id === a);
      const staffB = availableStaff.find((s) => s.id === b);
      const rankA = (staffA?.rank as RankType) || "사원";
      const rankB = (staffB?.rank as RankType) || "사원";
      return (
        (RankWeight[rankA] ?? 10) - (RankWeight[rankB] ?? 10)
      );
    });
    setSelectedApproverIds(newIds);
  };

  const handleRemoveApprover = (uid: string) => {
    setSelectedApproverIds((prev) => prev.filter((id) => id !== uid));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creditRiskResult && !creditRiskResult.isAllowed) {
      alert(creditRiskResult.message);
      return;
    }
    setSubmitting(true);

    const approvalLine: ApprovalStep[] = selectedApproverIds.map((uid) => {
      const s = availableStaff.find((x) => x.id === uid);
      return {
        uid: s.id,
        name: s.user_name || "이름 없음",
        rank: s.rank || "사원",
        status: "PENDING",
      };
    });

    const success = await onCreate(
      selectedSupplierId,
      requestDate,
      memo,
      items,
      approvalLine
    );
    setSubmitting(false);
    if (success) {
      onClose();
    }
  };

  return {
    appUser,
    selectedSupplierId,
    setSelectedSupplierId,
    requestDate,
    setRequestDate,
    memo,
    setMemo,
    items,
    setItems,
    submitting,
    availableStaff,
    selectedApproverIds,
    totalAmount,
    creditRiskResult,
    handleItemChange,
    handleApproverSelect,
    handleRemoveApprover,
    handleSubmit,
  };
}
