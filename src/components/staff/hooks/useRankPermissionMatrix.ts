import { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { RankWeight } from "@/constants/rankWeight";
import { useLanguage } from "@/contexts/LanguageContext";
import { useApiClient } from "@/lib/apiClient";
import { RankPermissionMatrix as MatrixType } from "@/utils/permissions";
import { toast } from "sonner";

export const RANKS = ["사원", "주임", "대리", "과장", "차장", "팀장", "부장", "지점장", "이사", "대표"] as const;

export interface PermissionModuleItem {
  key: string;
  label: string;
  kind: 'write' | 'view';
  pairWriteKey?: string;
}

export const MODULES: readonly PermissionModuleItem[] = [
  // 쓰기 5개
  { key: "canWriteFinance",    label: "재무/회계 쓰기",       kind: "write" },
  { key: "canWriteSales",      label: "영업/수주 쓰기",       kind: "write" },
  { key: "canWriteProduction", label: "생산/MES 쓰기",       kind: "write" },
  { key: "canManageWarehouse", label: "창고/재고 관리",       kind: "write" },
  { key: "canApproveOrders",   label: "결재 승인",           kind: "write" },
  { key: "canUnlockLicenseSeat", label: "라이선스 잠김 해제", kind: "write" },
  { key: "canManageLicenseSeats", label: "라이선스 추가·삭제", kind: "write" },
  { key: "canEditRankPermissions", label: "직급 권한 수정",   kind: "write" },
  { key: "canUnlockMonthClose", label: "월 마감 해제",       kind: "write" },
  // 보기 7개
  { key: "canViewFinance",     label: "재무/회계 보기",       kind: "view", pairWriteKey: "canWriteFinance" },
  { key: "canViewHR",          label: "인사/근태 보기",       kind: "view" },
  { key: "canViewSales",       label: "영업/수주 보기",       kind: "view", pairWriteKey: "canWriteSales" },
  { key: "canViewProduction",  label: "생산/MES 보기",       kind: "view", pairWriteKey: "canWriteProduction" },
  { key: "canViewWarehouse",   label: "창고/재고 보기",       kind: "view", pairWriteKey: "canManageWarehouse" },
  { key: "canViewLogistics",   label: "SCM·발주·출하 보기",   kind: "view", pairWriteKey: "canApproveOrders" },
  { key: "canViewApproval",    label: "전자결재 보기",        kind: "view" },
] as const;

export function clampViewThresholds(inputThresholds: Record<string, string>): Record<string, string> {
  const result: Record<string, string> = { ...inputThresholds };
  for (const m of MODULES) {
    if (m.kind === 'view' && m.pairWriteKey) {
      const viewWeight = RankWeight[(result[m.key] || '대표') as keyof typeof RankWeight] ?? 100;
      const writeWeight = RankWeight[(result[m.pairWriteKey] || '대표') as keyof typeof RankWeight] ?? 100;
      if (viewWeight > writeWeight) result[m.key] = result[m.pairWriteKey] || '대표';
    }
  }
  return result;
}

export const MATRIX_EDIT_MIN_WEIGHT = 90;

export function useRankPermissionMatrix() {
  const { appUser } = useAuth();
  const { t } = useLanguage();
  const tRef = useRef(t);
  tRef.current = t;
  const apiFetch = useApiClient();
  const companyCode = appUser?.company_code;

  const [thresholds, setThresholds] = useState<Record<string, string>>({
    canWriteFinance: "부장", canWriteSales: "과장", canWriteProduction: "대리",
    canManageWarehouse: "과장", canApproveOrders: "부장", canViewWarehouse: "사원",
    canViewApproval: "사원", canViewFinance: "대표", canViewHR: "대표",
    canViewSales: "대표", canViewProduction: "대표", canViewLogistics: "대표",
  });
  const [hasMismatch, setHasMismatch] = useState(false);
  const [isMigrated, setIsMigrated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const myWeight = RankWeight[appUser?.rank ?? "사원"] ?? 0;
  const canEdit = appUser?.role === "master" || myWeight >= MATRIX_EDIT_MIN_WEIGHT;

  const fetchMatrix = useCallback(async () => {
    if (!companyCode) return;
    setIsLoading(true);
    try {
      const res = await apiFetch("/api/v2/settings/rank-permissions");
      if (!res.ok) throw new Error("fetch failed");
      const data = await res.json();
      const currentMatrix: MatrixType = data.matrix ?? {};
      setIsMigrated(data.migrated ?? false);

      // 모듈별로 최소 허용 직급(threshold) 파싱
      const newThresholds: Record<string, string> = {};
      let mismatchFound = false;

      MODULES.forEach(m => {
        // 가장 낮은 weight의 허용 직급 찾기
        let lowestAllowedRank: string | null = null;
        let nonStandardPattern = false;

        RANKS.forEach(rank => {
          const isAllowed = (currentMatrix[rank] as any)?.[m.key] === true;
          if (isAllowed && !lowestAllowedRank) {
            lowestAllowedRank = rank;
          }
        });

        const selectedThreshold = lowestAllowedRank || "대표";
        newThresholds[m.key] = selectedThreshold;

        // 패턴이 "threshold 이상 모두 true, 미만 모두 false"와 일치하지 않는지 검사
        const thresholdWeight = RankWeight[selectedThreshold as keyof typeof RankWeight] || 100;
        RANKS.forEach(rank => {
          const w = RankWeight[rank];
          const isAllowed = (currentMatrix[rank] as any)?.[m.key] === true;
          const expected = w >= thresholdWeight;
          if (isAllowed !== expected) {
            nonStandardPattern = true;
          }
        });

        if (nonStandardPattern) {
          mismatchFound = true;
        }
      });

      setThresholds(newThresholds);
      setHasMismatch(mismatchFound);
    } catch (err) {
      console.error("[RankPermissionMatrix] fetch error:", err);
      toast.error(tRef.current("권한 매트릭스를 불러오는 중 오류가 발생했습니다."));
    } finally {
      setIsLoading(false);
    }
  }, [companyCode, apiFetch]);

  useEffect(() => {
    fetchMatrix();
  }, [fetchMatrix]);

  const handleSave = async () => {
    if (!canEdit) return;
    setIsSaving(true);
    try {
      const clamped = clampViewThresholds(thresholds);
      let wasClamped = false;
      for (const m of MODULES) {
        if (clamped[m.key] !== thresholds[m.key]) {
          wasClamped = true;
          break;
        }
      }
      if (wasClamped) {
        setThresholds(clamped);
      }

      // 모듈 각각의 드롭다운 임계값을 바탕으로 MatrixType 구조체(직급 × 모듈 boolean) 생성
      const computedMatrix: MatrixType = {};
      RANKS.forEach(rank => {
        const rWeight = RankWeight[rank];
        const rowPermissions: Record<string, boolean> = {};
        MODULES.forEach(m => {
          const thresholdRank = clamped[m.key] || "대표";
          const tWeight = RankWeight[thresholdRank as keyof typeof RankWeight] || 100;
          rowPermissions[m.key] = rWeight >= tWeight;
        });
        computedMatrix[rank] = rowPermissions as any;
      });

      const res = await apiFetch("/api/v2/settings/rank-permissions", {
        method: "PUT",
        body: JSON.stringify({ matrix: computedMatrix }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "저장 실패");
      }
      setIsMigrated(true);
      setHasMismatch(false);
      toast.success(tRef.current("직급별 권한 기준이 저장되었습니다."));
      if (wasClamped) {
        toast.info(tRef.current("보기 기준을 쓰기 기준에 맞춰 낮췄습니다."));
      }
    } catch (err: any) {
      console.error("[RankPermissionMatrix] save error:", err);
      toast.error(err.message || tRef.current("저장 중 오류가 발생했습니다."));
    } finally {
      setIsSaving(false);
    }
  };

  return {
    thresholds,
    setThresholds,
    hasMismatch,
    isMigrated,
    isLoading,
    isSaving,
    canEdit,
    handleSave,
  };
}
