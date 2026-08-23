"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { db } from "@/lib/firebase";
import { doc, onSnapshot } from "firebase/firestore";
import { DEFAULT_APPROVAL_POLICY, type ApprovalPolicyConfig } from "@/types/approvalPolicy";
import { toast } from "sonner";

export function useApprovalPolicy() {
  const { appUser } = useAuth();
  const [policy, setPolicy] = useState<ApprovalPolicyConfig>(DEFAULT_APPROVAL_POLICY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!appUser?.company_code) {
      setPolicy(DEFAULT_APPROVAL_POLICY);
      setLoading(false);
      return;
    }

    const docRef = doc(db, "Companies", appUser.company_code, "Settings", "approval_policy");
    const unsubscribe = onSnapshot(
      docRef,
      (snapshot) => {
        if (snapshot.exists()) {
          const data = snapshot.data() as Partial<ApprovalPolicyConfig>;
          setPolicy({ ...DEFAULT_APPROVAL_POLICY, ...data });
        } else {
          setPolicy(DEFAULT_APPROVAL_POLICY);
        }
        setLoading(false);
      },
      (error) => {
        console.error("Firestore onSnapshot error for approval_policy:", error);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [appUser?.company_code]);

  const updatePolicy = useCallback(async (newPolicy: Partial<ApprovalPolicyConfig>): Promise<boolean> => {
    if (!appUser?.company_code) {
      toast.error("소속 회사 정보를 찾을 수 없습니다.");
      return false;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/approval/policy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ policy: newPolicy }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "정책 저장 실패");
      }

      toast.success("결재 승인 정책이 성공적으로 저장되었습니다.");
      return true;
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "결재 정책 저장에 실패했습니다.");
      return false;
    } finally {
      setSaving(false);
    }
  }, [appUser?.company_code]);

  return {
    policy,
    loading,
    saving,
    updatePolicy,
  };
}
