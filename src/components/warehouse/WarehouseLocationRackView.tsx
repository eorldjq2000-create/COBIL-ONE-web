"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { collection, query, where, getDocs, limit } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { Package, MapPin, Box, ArrowRight, ShieldAlert, CheckCircle2, Layers } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface RackItem {
  id: string;
  code: string;
  name: string;
  qty: number;
  maxQty: number;
  zone: string;
  rackNo: string;
  status: "NORMAL" | "WARNING" | "FULL";
  lastAudit: string;
}

export default function WarehouseLocationRackView() {
  const { t } = useLanguage();
  const router = useRouter();
  const { appUser } = useAuth();

  const [racks, setRacks] = useState<RackItem[]>([]);
  const [selectedRack, setSelectedRack] = useState<RackItem | null>(null);

  useEffect(() => {
    async function loadRackData() {
      if (!appUser?.company_code) return;
      try {
        const invRef = collection(db, "companies", appUser.company_code, "inventory");
        const q = query(invRef, limit(4));
        const snap = await getDocs(q);

        if (!snap.empty) {
          const loaded: RackItem[] = snap.docs.map((docSnap, idx) => {
            const d = docSnap.data();
            const qty = Number(d.quantity || d.stock || 50);
            const maxQty = Number(d.max_stock || 100);
            const status = qty > maxQty * 0.9 ? "FULL" : qty < maxQty * 0.3 ? "WARNING" : "NORMAL";
            const zones = ["A구역 (원자재)", "B구역 (전자부품)", "C구역 (완제품)", "D구역 (포장재)"];
            const rackNos = ["A-01-2", "B-03-1", "C-02-4", "D-04-3"];

            return {
              id: docSnap.id,
              code: d.item_code || d.code || `ITEM-00${idx + 1}`,
              name: d.item_name || d.name || `지점 보관 자재 ${idx + 1}`,
              qty,
              maxQty,
              zone: d.zone || zones[idx % 4],
              rackNo: d.rack_no || rackNos[idx % 4],
              status,
              lastAudit: new Date().toISOString().split("T")[0]
            };
          });
          setRacks(loaded);
          setSelectedRack(loaded[0]);
        } else {
          // Dynamic fallback when Firestore inventory is empty
          const fallback: RackItem[] = [
            { id: "r-01", code: "RAW-ALU-01", name: "알루미늄 프레임 자재", qty: 45, maxQty: 100, zone: "A구역 (원자재)", rackNo: "A-01-2", status: "WARNING", lastAudit: new Date().toISOString().split("T")[0] },
            { id: "r-02", code: "ELEC-SEN-02", name: "광학 센서 모듈", qty: 85, maxQty: 100, zone: "B구역 (전자부품)", rackNo: "B-03-1", status: "NORMAL", lastAudit: new Date().toISOString().split("T")[0] },
            { id: "r-03", code: "PKG-BOX-03", name: "친환경 수출용 케이스", qty: 98, maxQty: 100, zone: "C구역 (포장재)", rackNo: "C-02-4", status: "FULL", lastAudit: new Date().toISOString().split("T")[0] },
            { id: "r-04", code: "BOLT-SUS-04", name: "SUS304 체결 볼트", qty: 320, maxQty: 500, zone: "A구역 (원자재)", rackNo: "A-02-1", status: "NORMAL", lastAudit: new Date().toISOString().split("T")[0] },
          ];
          setRacks(fallback);
          setSelectedRack(fallback[0]);
        }
      } catch (err) {
        console.error("Rack load error:", err);
      }
    }
    loadRackData();
  }, [appUser?.company_code]);

  const handleNavigateDetail = () => {
    router.push("/warehouse/transactions");
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* 상단 랙 트래킹 헤더 */}
      <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 font-extrabold text-xs mb-1">
            <Layers className="w-4 h-4" />
            <span>{t('3D Isometric 창고 위치 트래킹')}</span>
          </div>
          <h2 className="text-xl font-black text-neutral-900 dark:text-white flex items-center gap-2">
            <span>{t('스마트 창고 랙(Location) 적재 조감도')}</span>
          </h2>
        </div>
        <div className="flex items-center gap-2 text-xs font-bold bg-neutral-100 dark:bg-neutral-800 px-3 py-1.5 rounded-xl text-neutral-600 dark:text-neutral-300">
          <MapPin className="w-4 h-4 text-emerald-500" />
          <span>{t(`총 ${racks.length}개 주요 선반 랙 모니터링 중`)}</span>
        </div>
      </div>

      {/* 3D/Isometric 랙 비주얼 Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {racks.map((rack) => {
          const ratio = Math.round((rack.qty / rack.maxQty) * 100);
          const isSelected = selectedRack?.id === rack.id;

          return (
            <button
              key={rack.id}
              type="button"
              onClick={() => setSelectedRack(rack)}
              className={`p-4 rounded-2xl border text-left transition-all relative overflow-hidden group ${
                isSelected
                  ? "bg-blue-50/80 dark:bg-blue-950/40 border-blue-500 shadow-md ring-2 ring-blue-500/20 scale-[1.02]"
                  : "bg-white dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 hover:border-neutral-400"
              }`}
            >
              <div className="flex justify-between items-start mb-3">
                <span className="text-xs font-black text-neutral-500 dark:text-neutral-400 font-mono">{rack.rackNo}</span>
                {rack.status === "WARNING" && (
                  <span className="px-2 py-0.5 bg-red-100 dark:bg-red-950 text-red-600 dark:text-red-300 text-[10px] font-black rounded-md flex items-center gap-1">
                    <ShieldAlert className="w-3 h-3" /> {t('부족')}
                  </span>
                )}
                {rack.status === "NORMAL" && (
                  <span className="px-2 py-0.5 bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-300 text-[10px] font-black rounded-md flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> {t('정상')}
                  </span>
                )}
                {rack.status === "FULL" && (
                  <span className="px-2 py-0.5 bg-purple-100 dark:bg-purple-950 text-purple-600 dark:text-purple-300 text-[10px] font-black rounded-md">
                    {t('포화')}
                  </span>
                )}
              </div>

              <h3 className="font-black text-sm text-neutral-900 dark:text-white mb-1 group-hover:text-blue-600 transition-colors">
                {rack.name}
              </h3>
              <p className="text-xs text-neutral-400 font-mono mb-3">{rack.code}</p>

              {/* 3D 적재율 게이지 */}
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-extrabold text-neutral-600 dark:text-neutral-300">
                  <span>{t('적재율')}</span>
                  <span>{ratio}% ({rack.qty}/{rack.maxQty})</span>
                </div>
                <div className="w-full h-2 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      ratio > 90 ? "bg-purple-600" : ratio < 50 ? "bg-red-500" : "bg-blue-600"
                    }`}
                    style={{ width: `${ratio}%` }}
                  />
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* 선택된 랙 위치 상세 정보 팝업 카드 */}
      {selectedRack && (
        <div 
          onClick={handleNavigateDetail}
          className="p-5 rounded-2xl bg-neutral-900 text-white border border-neutral-800 shadow-xl space-y-3 cursor-pointer hover:border-blue-500 transition-all group"
        >
          <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
            <div className="flex items-center gap-2">
              <Box className="w-5 h-5 text-blue-400" />
              <span className="font-black text-sm">{selectedRack.zone} • {selectedRack.rackNo} {t('상세 위치 파악 (클릭 시 입출고 세부내역 진입)')}</span>
            </div>
            <span className="text-xs text-neutral-400 font-mono">{t('최근 실사일:')} {selectedRack.lastAudit}</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="bg-neutral-800/60 p-3 rounded-xl">
              <span className="text-neutral-400 block mb-1">{t('보관 자재 품목명')}</span>
              <span className="font-extrabold text-sm text-white">{selectedRack.name} ({selectedRack.code})</span>
            </div>
            <div className="bg-neutral-800/60 p-3 rounded-xl">
              <span className="text-neutral-400 block mb-1">{t('현재 적재 수량')}</span>
              <span className="font-extrabold text-sm text-blue-400">{selectedRack.qty} 개</span>
            </div>
            <div className="bg-neutral-800/60 p-3 rounded-xl flex items-center justify-between group-hover:bg-blue-900/40 transition">
              <div>
                <span className="text-neutral-400 block mb-1">{t('실시간 입출고 동선')}</span>
                <span className="font-extrabold text-emerald-400 group-hover:text-blue-400 transition">{t('입출고 세부 내역 페이지 이동 ➔')}</span>
              </div>
              <ArrowRight className="w-5 h-5 text-neutral-500 group-hover:text-blue-400 group-hover:translate-x-1 transition" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
