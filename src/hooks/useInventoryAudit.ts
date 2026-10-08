"use client";

import { useState, useEffect } from "react";
import { collection, collectionGroup, onSnapshot, query, where } from "firebase/firestore";
import { subscribeScoped } from "@/lib/branch/clientScope";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

export interface AuditItem {
  id: string; list_id?: string; item_name: string; quantity: number; safety_stock: number; qc_hold_qty?: number;
}

export interface AuditInput {
  item_id: string; list_id: string; item_name: string; system_qty: number; physical_qty: number;
  qc_hold_qty?: number; hold_qty_counted?: number;
}

export interface AuditDraft {
  id: string; audit_date: string; status: "PENDING_CFO" | "COMPLETED"; total_loss: number;
  items: { item_id: string; item_name: string; system_qty: number; physical_qty: number; loss_amount: number; hold_qty_counted?: number }[];
}

export function useInventoryAudit() {
  const { appUser } = useAuth();
  const [items, setItems] = useState<AuditItem[]>([]);
  const [auditInputs, setAuditInputs] = useState<AuditInput[]>([]);
  const [drafts, setDrafts] = useState<AuditDraft[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const cc = appUser?.company_code;
    if (!cc) return;

    const qItems = query(collectionGroup(db, "Items"), where("company_code", "==", cc));
    const unsubItems = onSnapshot(
      qItems,
      (snap) => {
        const list: AuditItem[] = snap.docs
          .filter(d => !d.data().is_deleted && d.ref.path.includes("/Lists/"))
          .map(d => ({
            id: d.id, list_id: d.ref.parent.parent?.id || "",
            item_name: (d.data().item_name || "") as string,
            quantity: Number(d.data().quantity || 0),
            safety_stock: Number(d.data().safety_stock || 10),
            qc_hold_qty: Number(d.data().qc_hold_qty || 0),
          }));
        setItems(list);
        setAuditInputs(list.map(it => {
          const hasHold = Boolean(it.qc_hold_qty && it.qc_hold_qty > 0);
          return {
            item_id: it.id, list_id: it.list_id || "", item_name: it.item_name,
            system_qty: it.quantity, physical_qty: it.quantity, qc_hold_qty: it.qc_hold_qty,
            ...(hasHold ? { hold_qty_counted: it.qc_hold_qty } : {}),
          };
        }));
        setLoading(false);
      },
      (err) => {
        console.error("자재 로드 실패:", err);
        setLoading(false);
      }
    );

    const q = query(collection(db, "Companies", cc, "InventoryAuditDrafts"), where("status", "==", "PENDING_CFO"));
    const unsubDrafts = subscribeScoped(q, (snap) => {
      setDrafts(snap.docs.map(doc => ({ id: doc.id, ...doc.data() as any })));
    });

    return () => { unsubItems(); unsubDrafts(); };
  }, [appUser]);

  const handleQtyChange = (itemId: string, val: number) => {
    setAuditInputs(prev => prev.map(input => input.item_id === itemId ? { ...input, physical_qty: Math.max(0, val) } : input));
  };

  const handleHoldQtyChange = (itemId: string, val: number) => {
    setAuditInputs(prev => prev.map(input => input.item_id === itemId ? { ...input, hold_qty_counted: val } : input));
  };

  const handleAuditSubmit = async () => {
    const diffs = auditInputs.filter(input => {
      const qtyDiff = input.system_qty !== input.physical_qty;
      const initialHold = input.qc_hold_qty ?? 0;
      const holdDiff = input.hold_qty_counted !== undefined && input.hold_qty_counted !== initialHold;
      return qtyDiff || holdDiff;
    });

    if (diffs.length === 0) {
      toast.info("차이가 있는 품목이 없습니다.");
      return;
    }

    const token = localStorage.getItem("cobil_auth_token") || "";
    try {
      const res = await fetch("/api/scm", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({
          action: "AUDIT_INVENTORY",
          payload: { auditData: { audit_date: new Date().toISOString() }, items: diffs }
        })
      });

      if (res.ok) {
        const data = await res.json();
        if (data.status === "PENDING_CFO") {
          toast.warning(`[오차 한도 초과] 총 손실 ${data.totalLossAmount}이 발생하여 CFO 승인 결재선으로 상신되었습니다.`);
        } else {
          toast.success("재고 실사 수량이 성공적으로 강제 조정 갱신되었습니다.");
        }
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || "실사 전송 실패");
      }
    } catch {
      toast.error("서버 통신 실패");
    }
  };

  const handleCfoApprove = async (draftId: string) => {
    const token = localStorage.getItem("cobil_auth_token") || "";
    try {
      const res = await fetch("/api/scm", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({ action: "CFO_RESOLVE_AUDIT", payload: { draftId } })
      });

      if (res.ok) {
        toast.success("CFO 결재 및 실재고 강제 조정 갱신이 완료되었습니다.");
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || "승인 실패");
      }
    } catch {
      toast.error("CFO 승인 실패");
    }
  };

  return {
    items, auditInputs, drafts, loading,
    handleQtyChange, handleHoldQtyChange, handleAuditSubmit, handleCfoApprove
  };
}
