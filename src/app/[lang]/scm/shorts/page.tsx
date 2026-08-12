"use client";

import React, { useState, useEffect, Suspense } from "react";
import SnapScrollContainer from "@/components/common/SnapScrollContainer";
import DetailDashboardTemplate from "@/components/common/DetailDashboardTemplate";
import { HeaderWidget, ProgressWidget, RelationWidget, AuditLogWidget } from "@/components/common/DetailWidgets";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { useFeatureFlags } from "@/contexts/FeatureFlagContext";
import { db } from "@/lib/firebase";
import { collection, query, onSnapshot, orderBy } from "firebase/firestore";
import { AlertCircle, Package, ArrowLeft } from "lucide-react";
import Link from "next/link";

interface ScmShortsItem {
  id: string;
  title: string;
  status: string;
  assignee: string;
  date: string;
  progress: number;
  relations: Array<{ id: string; name: string; detail: string }>;
  logs: Array<{ id: string; timestamp: string; user: string; action: string }>;
}

function ScmShortsContent() {
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const { isDemoMode } = useFeatureFlags();
  const [items, setItems] = useState<ScmShortsItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Demo Mode일 때 기존 데모 데이터 제공
    if (isDemoMode) {
      setItems([
        {
          id: "scm-demo-01",
          title: "물류 수불 번호 #SCM-2026-0792 (인천 메인창고 ➔ 부산 1지점)",
          status: "정상 검수완료",
          assignee: "SCM 담당자",
          date: "2026-08-12",
          progress: 75,
          relations: [
            { id: "r1", name: t("출발지/목적지"), detail: "인천 메인창고 ➔ 부산 1지점" },
            { id: "r2", name: t("운송장 번호"), detail: "CJ대한통운 654-991823" },
            { id: "r3", name: t("수주서 번호"), detail: "SO-2026-0792" },
          ],
          logs: [
            { id: "l1", timestamp: "2026-08-12 10:00", user: "시스템", action: t("SCM 물류 트래킹 생성") }
          ]
        }
      ]);
      setLoading(false);
      return;
    }

    if (!appUser?.company_code) {
      setLoading(false);
      return;
    }

    const q = query(
      collection(db, "Companies", appUser.company_code, "Shipments"),
      orderBy("created_at", "desc")
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs: ScmShortsItem[] = snapshot.docs.map((d) => {
        const data = d.data();
        const statusHistory = data.status_history || [];
        const currentStatus = statusHistory.length > 0 ? statusHistory[statusHistory.length - 1].status : (data.status || "READY");
        
        let statusText = "출하 대기";
        let progress = 25;
        if (currentStatus === "DELIVERED") {
          statusText = "배송 완료";
          progress = 100;
        } else if (currentStatus === "SHIPPED" || currentStatus === "IN_TRANSIT") {
          statusText = "배송 중";
          progress = 75;
        } else if (currentStatus === "INSPECTED") {
          statusText = "검수 완료";
          progress = 50;
        }

        const dateStr = data.updated_at ? new Date(data.updated_at.seconds * 1000).toISOString().split("T")[0] : (data.created_at ? new Date(data.created_at.seconds * 1000).toISOString().split("T")[0] : new Date().toISOString().split("T")[0]);

        return {
          id: d.id,
          title: `출하 송장 #${data.invoice_no || d.id.slice(0, 8)} (수주: ${data.order_number || "미지정"})`,
          status: statusText,
          assignee: data.processor_id || appUser.user_name || "물류 담당자",
          date: dateStr,
          progress: progress,
          relations: [
            { id: "r1", name: t("수주서 번호"), detail: data.order_number || t("미지정") },
            { id: "r2", name: t("택배사 / 운송장"), detail: `${data.carrier || "CJ대한통운"} / ${data.invoice_no || "운송장 미발급"}` },
            { id: "r3", name: t("렉 위치 / LOT"), detail: `로케이션: ${data.bin_location_code || "A-01"} | LOT: ${data.lot_number || "N/A"}` },
          ],
          logs: statusHistory.map((sh: any, idx: number) => ({
            id: `sh-${idx}`,
            timestamp: sh.updated_at ? sh.updated_at.replace("T", " ").substring(0, 16) : new Date().toISOString().replace("T", " ").substring(0, 16),
            user: sh.processor_id || "물류 시스템",
            action: `${sh.status}: ${sh.details || "상태 변경"}`
          })).concat(statusHistory.length === 0 ? [{ id: "l0", timestamp: dateStr, user: appUser.user_name || "시스템", action: "출하 데이터 등록" }] : [])
        };
      });

      setItems(docs);
      setLoading(false);
    }, (err) => {
      console.error("Shipments shorts sync error:", err);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [appUser?.company_code, isDemoMode, t]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full p-8">
        <div className="p-8 bg-neutral-900 rounded-2xl border border-neutral-800 animate-pulse text-center w-full max-w-lg">
          <div className="h-6 bg-neutral-800 rounded w-1/2 mx-auto mb-4" />
          <div className="h-4 bg-neutral-800 rounded w-3/4 mx-auto mb-2" />
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="flex items-center justify-center h-full p-8">
        <div className="p-8 text-center bg-neutral-900 rounded-2xl border border-dashed border-neutral-800 space-y-3 max-w-md shadow">
          <AlertCircle className="w-10 h-10 text-neutral-400 mx-auto" />
          <p className="text-sm font-bold text-neutral-200">{t('숏츠 뷰에 표시할 물류/배송 데이터가 없습니다.')}</p>
          <p className="text-xs text-neutral-400">{t('SCM 물류 & 배송 대시보드에서 신규 출고 지시를 등록해 보세요.')}</p>
        </div>
      </div>
    );
  }

  return (
    <SnapScrollContainer onSnapChange={(id) => console.log("Snapped to SCM shorts:", id)}>
      {items.map((item) => (
        <DetailDashboardTemplate key={item.id} id={item.id}>
          {/* Header */}
          <HeaderWidget
            title={item.title}
            status={item.status}
            assignee={item.assignee}
            date={item.date}
          />

          {/* Progress */}
          <ProgressWidget progress={item.progress} />

          {/* Flexible Layout for Relation & AuditLog */}
          <div className="flex flex-col md:flex-row gap-4 flex-1 min-h-0">
            <RelationWidget items={item.relations} />
            <AuditLogWidget logs={item.logs} />
          </div>
        </DetailDashboardTemplate>
      ))}
    </SnapScrollContainer>
  );
}

export default function ScmShortsDashboardPage() {
  const { t } = useLanguage();
  return (
    <div className="relative w-full h-[100dvh] overflow-hidden bg-neutral-950 text-white">
      <div className="max-w-4xl mx-auto flex items-center justify-between p-4 border-b border-neutral-800 z-10 relative">
        <div className="flex items-center gap-3">
          <Link href="/scm" className="p-2 bg-neutral-900 rounded-xl hover:bg-neutral-800 transition">
            <ArrowLeft className="w-5 h-5 text-neutral-400" />
          </Link>
          <div>
            <span className="text-xs font-bold text-blue-400 uppercase tracking-wider">{t('B2B 숏츠형 물류 뷰어')}</span>
            <h1 className="text-xl font-black">{t('sub.scm.dashboard')} (Shorts)</h1>
          </div>
        </div>
      </div>

      <Suspense fallback={<div className="p-8 text-center text-gray-400">{t('로딩 중...')}</div>}>
        <ScmShortsContent />
      </Suspense>
    </div>
  );
}
