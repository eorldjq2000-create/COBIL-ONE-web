"use client";

import React, { useState, useEffect } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { ShieldCheck } from "lucide-react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { isModuleAllowed } from "@/lib/subscription/trialRule";
import ModalPortal from "@/components/common/ModalPortal";

import { QmsStatsCards } from "./components/QmsStatsCards";
import { QmsInspectionsTab } from "./tabs/QmsInspectionsTab";
import { QmsNcrsTab } from "./tabs/QmsNcrsTab";
import { QmsCapasTab } from "./tabs/QmsCapasTab";
import { QmsSqmTab } from "./tabs/QmsSqmTab";
import { QmsHoldsTab } from "./tabs/QmsHoldsTab";
import { QmsFinishedGoodsTab } from "./tabs/QmsFinishedGoodsTab";
import { QmsInspectionModal } from "./modals/QmsInspectionModal";
import { QmsNcrModal } from "./modals/QmsNcrModal";
import { QmsHoldModal } from "./modals/QmsHoldModal";
import { QmsInstrumentsTab } from "./instruments/QmsInstrumentsTab";
import { QmsQueueTab } from "./tabs/QmsQueueTab";
import { QmsSpecsTab } from "./tabs/QmsSpecsTab";
import { QmsSpcTab } from "./tabs/QmsSpcTab";
import { QmsInspectionEntryModal } from "./modals/QmsInspectionEntryModal";
import { QmsSpecEditorModal } from "./modals/QmsSpecEditorModal";
import { QmsConcessionModal } from "./modals/QmsConcessionModal";
import type { QmsSpec } from "@/lib/qms/qmsSpecTypes";
import { apiFetch } from "@/lib/apiClient";
import { parseQmsList, buildDispositionRequest, buildInspectionRequest, buildReleaseHoldRequest } from "./qmsDashboardData";
import { QmsTabNav, type QmsTab } from "./components/QmsTabNav";
import { QmsHeaderActions } from "./components/QmsHeaderActions";

const MobileBarcodeScanner = dynamic(() => import("@/components/mobile/MobileBarcodeScanner"), { ssr: false });

export default function QmsDashboardView() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [activeTab, setActiveTab] = useState<QmsTab>("inspections");
  const [selectedQueueInsp, setSelectedQueueInsp] = useState<Record<string, unknown> | null>(null);
  const [showEntryModal, setShowEntryModal] = useState(false);
  const [showSpecModal, setShowSpecModal] = useState(false);
  const [editingSpec, setEditingSpec] = useState<QmsSpec | null>(null);
  const [concessionInsp, setConcessionInsp] = useState<Record<string, unknown> | null>(null);

  const u = appUser as Record<string, unknown> | null | undefined;
  const hasProductionModule = Boolean(
    isModuleAllowed({
      subscriptionStatus: appUser?.subscriptionStatus,
      trial_ends_at: u?.trial_ends_at,
      created_at: u?.created_at,
      subscription_end_date: u?.subscription_end_date,
      moduleStatus: appUser?.activeModules?.production?.status,
      role: appUser?.role,
    })
  );

  const [inspections, setInspections] = useState<any[]>([]);
  const [ncrs, setNcrs] = useState<any[]>([]);
  const [holds, setHolds] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  // 모달 제어
  const [showScanner, setShowScanner] = useState(false);
  const [showInspModal, setShowInspModal] = useState(false);
  const [showNcrModal, setShowNcrModal] = useState(false);
  const [showHoldModal, setShowHoldModal] = useState(false);

  // 폼 상태
  const [inspForm, setInspForm] = useState({
    inspection_type: "INCOMING",
    item_code: "",
    item_name: "",
    lot_number: "",
    lot_size: "" as number | string,
    sample_size: 50,
    defect_count: 0,
    notes: "",
  });

  const [ncrForm, setNcrForm] = useState({
    title: "",
    source: "INCOMING_INSPECTION",
    item_code: "",
    item_name: "",
    lot_number: "",
    affected_qty: 1,
    defect_description: "",
  });

  const [holdForm, setHoldForm] = useState({
    lot_id: "",
    hold_qty: 1,
    reason: "품질 검사 불합격 긴급 격리",
  });

  const [holdsError, setHoldsError] = useState<boolean | 'forbidden' | 'unsubscribed'>(false);

  const fetchQmsData = async () => {
    setLoading(true);
    try {
      const [inspRes, ncrRes, holdsRes] = await Promise.all([
        fetch("/api/qms/inspections"),
        fetch("/api/qms/ncrs"),
        fetch("/api/qms/lots/holds").catch(() => null),
      ]);

      if (inspRes.ok) {
        const data = await inspRes.json();
        setInspections(parseQmsList(data));
      }
      if (ncrRes.ok) {
        const data = await ncrRes.json();
        setNcrs(parseQmsList(data));
      }
      if (holdsRes && holdsRes.ok) {
        const data = await holdsRes.json();
        setHolds(parseQmsList(data));
        setHoldsError(false);
      } else {
        const d = holdsRes?.status === 403 ? await holdsRes.json().catch(() => null) : null;
        const e = d?.error;
        setHoldsError(e === '품질 권한이 없습니다.' ? 'forbidden' : typeof e === 'string' && /is not subscribed/.test(e) ? 'unsubscribed' : true);
      }
    } catch (err) {
      console.error("QMS data fetch failed", err);
      setHoldsError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchQmsData();
  }, []);

  const handleScanResult = (decodedText: string) => {
    toast.success(t(`바코드 인식 완료: ${decodedText}`));
    setShowScanner(false);
    setInspForm((prev) => ({ ...prev, lot_number: decodedText }));
    setNcrForm((prev) => ({ ...prev, lot_number: decodedText }));
    setHoldForm((prev) => ({ ...prev, lot_id: decodedText }));
  };

  const handleCreateInspection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspForm.item_code) {
      toast.error(t("품목 코드를 입력하세요."));
      return;
    }
    try {
      const req = buildInspectionRequest(inspForm);
      const res = await fetch(req.url, {
        method: req.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req.body),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "검사 등록 실패");
      }
      toast.success(t("품질 검사가 등록 및 판정되었습니다."));
      setShowInspModal(false);
      fetchQmsData();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleCreateNcr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ncrForm.title || !ncrForm.item_code) {
      toast.error(t("필수 정보를 입력하세요."));
      return;
    }
    try {
      const res = await fetch("/api/qms/ncrs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: ncrForm.title,
          source: ncrForm.source,
          item: { matCode: ncrForm.item_code, itemName: ncrForm.item_name || ncrForm.item_code },
          lot: { lot_number: ncrForm.lot_number || "LOT-DEFAULT" },
          affected_qty: Number(ncrForm.affected_qty),
          defect_description: ncrForm.defect_description,
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "NCR 발행 실패");
      }
      toast.success(t("부적합 보고서(NCR)가 발행되었습니다."));
      setShowNcrModal(false);
      fetchQmsData();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleHoldLot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!holdForm.lot_id) {
      toast.error(t("격리할 LOT 번호를 입력하세요."));
      return;
    }
    try {
      const res = await fetch("/api/qms/lots/holds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lot_id: holdForm.lot_id,
          hold_qty: Number(holdForm.hold_qty),
          reason: holdForm.reason,
          action: "HOLD",
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(res.status === 403 && data.error === '품질 권한이 없습니다.' ? t('품질 권한이 없습니다') : (data.error || "LOT 보류 처리 실패"));
      }
      toast.success(t("LOT가 안전하게 격리 보류(Hold) 처리되었습니다."));
      setShowHoldModal(false);
      fetchQmsData();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleReleaseHold = async (lotId: string, holdId: string) => {
    try {
      const req = buildReleaseHoldRequest(lotId, holdId);
      const res = await fetch(req.url, {
        method: req.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req.body),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(res.status === 403 && data.error === '품질 권한이 없습니다.' ? t('품질 권한이 없습니다') : (data.error || "보류 해제 실패"));
      }
      toast.success(t("LOT 보류 상태가 정상 해제되었습니다."));
      fetchQmsData();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleDisposition = async (ncrId: string, action: string) => {
    try {
      const req = buildDispositionRequest(ncrId, action, 1, "품질 관리자 현장 승인 처분");
      const res = await fetch(req.url, {
        method: req.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req.body),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "처분 실패");
      }
      toast.success(t(`NCR 처분(${action})이 안전하게 승인되었습니다.`));
      fetchQmsData();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleSaveSpec = async (payload: Partial<QmsSpec>) => {
    const res = await apiFetch("/api/qms/specs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || t("기준서 저장 실패"));
      (err as { code?: string; active_spec_id?: string }).code = data.code;
      (err as { code?: string; active_spec_id?: string }).active_spec_id = data.active_spec_id;
      throw err;
    }
    toast.success(t("기준서가 저장되었습니다."));
    setShowSpecModal(false);
    setEditingSpec(null);
  };

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-7xl mx-auto">
      {/* 1. 헤더 영역 */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-4 qms-header-box">
        <div>
          <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
            {t("품질 보증 & 부적합 관리 (QMS)")}
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            {t("ISO 2859-1 AQL 통계적 샘플링 검사, 부적합(NCR) 보고서 및 원자적 LOT 출고 격리 파이프라인")}
          </p>
        </div>
      </div>

      {/* 2. 핵심 지표 카드 */}
      <div className="qms-stats-grid">
        <QmsStatsCards inspections={inspections} ncrs={ncrs} />
      </div>

      {/* 3. 탭 네비게이션 & 액션 버튼 */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 qms-tabs-area">
        <QmsTabNav activeTab={activeTab} setActiveTab={setActiveTab} inspectionCount={inspections.length} ncrCount={ncrs.length} hasProductionModule={hasProductionModule} />

        <QmsHeaderActions
          activeTab={activeTab}
          onScan={() => setShowScanner(true)}
          onCreateInsp={() => setShowInspModal(true)}
          onCreateNcr={() => setShowNcrModal(true)}
          onCreateHold={() => setShowHoldModal(true)}
          onCreateSpec={() => {
            setEditingSpec(null);
            setShowSpecModal(true);
          }}
        />
      </div>

      {/* 4. 탭별 뷰 컴포넌트 */}
      {activeTab === "queue" && (
        <QmsQueueTab
          onSelectInspection={(insp) => {
            setSelectedQueueInsp(insp);
            setShowEntryModal(true);
          }}
          onOpenCreatePendingModal={() => setShowInspModal(true)}
        />
      )}
      {activeTab === "inspections" && (
        <QmsInspectionsTab
          inspections={inspections}
          onRequestConcession={(insp) => setConcessionInsp(insp)}
        />
      )}
      {activeTab === "ncrs" && <QmsNcrsTab ncrs={ncrs} onDisposition={handleDisposition} onRefresh={fetchQmsData} />}
      {activeTab === "capas" && <QmsCapasTab />}
      {activeTab === "sqm" && <QmsSqmTab />}
      {activeTab === "holds" && <QmsHoldsTab holds={holds} onReleaseHold={handleReleaseHold} loadError={holdsError} />}
      {activeTab === "instruments" && <QmsInstrumentsTab />}
      {activeTab === "finishedGoods" && hasProductionModule && <QmsFinishedGoodsTab />}
      {activeTab === "specs" && (
        <QmsSpecsTab
          onOpenCreateSpec={(baseSpec) => {
            setEditingSpec(baseSpec || null);
            setShowSpecModal(true);
          }}
          onViewSpec={(spec) => {
            setEditingSpec(spec);
            setShowSpecModal(true);
          }}
        />
      )}
      {activeTab === "spc" && <QmsSpcTab />}

      {/* 5. 모달 컴포넌트 */}
      <QmsInspectionModal
        isOpen={showInspModal}
        onClose={() => setShowInspModal(false)}
        inspForm={inspForm}
        setInspForm={setInspForm}
        onSubmit={handleCreateInspection}
      />

      <QmsNcrModal
        isOpen={showNcrModal}
        onClose={() => setShowNcrModal(false)}
        ncrForm={ncrForm}
        setNcrForm={setNcrForm}
        onSubmit={handleCreateNcr}
      />

      <QmsHoldModal
        isOpen={showHoldModal}
        onClose={() => setShowHoldModal(false)}
        holdForm={holdForm}
        setHoldForm={setHoldForm}
        onSubmit={handleHoldLot}
      />

      <QmsInspectionEntryModal
        isOpen={showEntryModal}
        onClose={() => {
          setShowEntryModal(false);
          setSelectedQueueInsp(null);
        }}
        inspection={selectedQueueInsp}
        onCompleted={() => {
          setShowEntryModal(false);
          setSelectedQueueInsp(null);
          fetchQmsData();
        }}
        onRequestConcession={() => {
          setConcessionInsp(selectedQueueInsp);
          setShowEntryModal(false);
        }}
      />

      <QmsSpecEditorModal
        isOpen={showSpecModal}
        onClose={() => {
          setShowSpecModal(false);
          setEditingSpec(null);
        }}
        baseSpec={editingSpec}
        onSave={handleSaveSpec}
      />

      <QmsConcessionModal
        isOpen={Boolean(concessionInsp)}
        onClose={() => setConcessionInsp(null)}
        inspection={concessionInsp}
        onSuccess={() => {
          setConcessionInsp(null);
          fetchQmsData();
        }}
      />

      {/* 바코드 스캐너 모달 */}
      {showScanner && (
        <ModalPortal>
        <div className="fixed inset-0 z-50 bg-black/80 flex flex-col items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white dark:bg-neutral-800 rounded-2xl p-4 space-y-4">
            <h3 className="font-bold text-center text-sm">{t("카메라로 LOT 바코드를 스캔하세요")}</h3>
            <MobileBarcodeScanner isOpen={showScanner} onScanSuccess={handleScanResult} onClose={() => setShowScanner(false)} />
          </div>
        </div>
        </ModalPortal>
      )}
    </div>
  );
}
