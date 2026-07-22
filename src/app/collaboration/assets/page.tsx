"use client";

import React, { useState, Suspense } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { useRentalAging, ContractType } from "@/hooks/useRentalAging";
import { Car, ShieldAlert, ArrowRightLeft, UserMinus, Wrench } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

function AssetsContent() {
    const { t } = useLanguage();
  // Rental Aging 훅 인풋 상태
  const [billingDate, setBillingDate] = useState("2025-01-15");
  const [contractType, setContractType] = useState<ContractType>("PeriodicRent");
  const [demandDate, setDemandDate] = useState("");

  const { ageDays, expirationLimit, isExpired, demandRemainingDays, demandProgress } = useRentalAging({
    billingDate,
    contractType,
    demandSentDate: demandDate || undefined
  });

  // 차량 한도 상태
  const [vehicleId, setVehicleId] = useState("VEHICLE-01");
  const [accumCost, setAccumCost] = useState("11000000");
  const [newExpense, setNewExpense] = useState("1500000");
  const [annualPayment, setAnnualPayment] = useState("7000000");
  const [ownershipType, setOwnershipType] = useState("LEASE");
  const [vehicleResult, setVehicleResult] = useState<string>("");

  // 이양 폼 상태
  const [empId, setEmpId] = useState("EMP-LEAVER");
  const [succId, setSuccId] = useState("EMP-SUCCESSOR");
  const [migResult, setMigResult] = useState<string>("");

  // 자재 차감 상태
  const [partId, setPartId] = useState("PART-CPU-01");
  const [deductQty, setDeductQty] = useState("5");
  const [lockResult, setLockResult] = useState<string>("");

  const [loading, setLoading] = useState(false);

  // 1. 차량 한도 체크 실행
  const handleCheckVehicleLimits = async () => {
    setLoading(true);
    setVehicleResult("");
    try {
      // Mock 차량 세팅을 위해 먼저 차량 정보를 업데이트하거나 바로 검증
      const res = await fetch("/api/proxy/collaboration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CHECK_VEHICLE_LIMITS",
          payload: {
            vehicleId,
            costDetail: {
              annual_payment: Number(annualPayment),
              insurance: 800000,
              tax: 400000,
              maintenance: 500000,
              accumulated_cost: Number(accumCost),
              new_expense: Number(newExpense)
            }
          }
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "차량 한도 조회에 실패했습니다.");

      setVehicleResult(
        `누적비용: ${data.accumulated_cost.toLocaleString()}원 (${data.isCostWarning ? "🚨 1,200만 원 초과 경보!" : "정상"}) \n` +
        `감가상각 상당액: ${data.calculated_depreciation_equivalent.toLocaleString()}원 (${data.isDepLimitWarning ? "🚨 800만 한도 초과!" : "정상"}) \n` +
        `상세: ${data.notice}`
      );
    } catch (e: any) {
      setVehicleResult("에러: " + e.message);
    } finally {
      setLoading(false);
    }
  };

  // 2. 권한 이양 결재 실행
  const handleApproveMigration = async () => {
    setLoading(true);
    setMigResult("");
    try {
      const res = await fetch("/api/proxy/collaboration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "APPROVE_RESIGNATION_AUTO_MIGRATION",
          payload: {
            resignationData: {
              employee_id: empId,
              successor_id: succId
            }
          }
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setMigResult(`사직 승인 완료 및 계약 권한 이양 성공 (이양된 계약: ${data.migratedCount}건, 감사로그 적재 완료)`);
    } catch (e: any) {
      setMigResult("에러: " + e.message);
    } finally {
      setLoading(false);
    }
  };

  // 3. 비관적 락 자재 차감 실행
  const handlePessimisticLockDeduct = async () => {
    setLoading(true);
    setLockResult("");
    try {
      const res = await fetch("/api/proxy/collaboration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "AS_PARTS_DEDUCT_PESSIMISTIC_LOCK",
          payload: {
            partId,
            deductQty: Number(deductQty)
          }
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setLockResult("자재 차감 성공: Read Committed 하 비관적 락(SELECT FOR UPDATE) 격리 통과 완료");
    } catch (e: any) {
      setLockResult("에러: " + e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-4 md:p-6 w-full max-w-7xl mx-auto space-y-6">
      {/* 상단 헤더 */}
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-indigo-50 dark:bg-indigo-900/30 rounded-lg text-indigo-650">
            <Car className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-gray-900 dark:text-white">{t('법인 자산 및 자금 관리 Portal')}</h1>
            <p className="text-xs text-gray-400 mt-0.5">{t('대여 시효 관리, 법인차량 비용 한도 검증 및 비관적 재고 락 제어')}</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 대여 소멸시효 계산기 (민법 제163조/164조) */}
        <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-6 shadow-sm space-y-4">
          <h2 className="text-sm font-extrabold text-gray-900 dark:text-white flex items-center gap-2">
            {t('📅 단기·정기 대여 소멸시효 계산기 (민법 제163/164조)')}</h2>
          
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div>
              <span className="text-gray-400">{t('청구예정일')}</span>
              <input type="date" className="w-full border p-2 rounded bg-transparent mt-1" value={billingDate} onChange={e=>setBillingDate(e.target.value)}/>
            </div>
            <div>
              <span className="text-gray-400">{t('대여 계약유형')}</span>
              <select className="w-full border p-2 rounded bg-transparent text-gray-900 dark:text-white mt-1" value={contractType} onChange={e=>setContractType(e.target.value as ContractType)}>
                <option value="SimpleRent">{t('단기대여 (1년 시효)')}</option>
                <option value="PeriodicRent">{t('정기대여 (3년 시효)')}</option>
                <option value="FinancialLease">{t('금융리스 (5년 시효)')}</option>
              </select>
            </div>
            <div>
              <span className="text-gray-400">{t('최고 송달일 (선택)')}</span>
              <input type="date" className="w-full border p-2 rounded bg-transparent mt-1" value={demandDate} onChange={e=>setDemandDate(e.target.value)}/>
            </div>
          </div>

          <div className="p-4 bg-neutral-50 dark:bg-neutral-850/50 rounded-xl space-y-2 text-xs">
            <p>{t('• 경과일수:')}<strong className="text-indigo-650">{ageDays}{t('일')}</strong> {t('/ 법정 소멸시효 기한:')}<strong>{expirationLimit}{t('일')}</strong></p>
            <p>{t('• 시효 만료 여부:')}{isExpired ? <span className="text-red-500 font-bold">{t('⚠️ 소멸시효 경과(채권 소멸 위험)')}</span> : <span className="text-green-500 font-bold">{t('정상 (시효 유효)')}</span>}</p>
            {demandRemainingDays !== null && (
              <div className="border-t pt-2 mt-2 space-y-1">
                <p>{t('• 최고(催告) 후 재판상 청구 기한 카운트다운 (180일):')}<strong className="text-red-500">{demandRemainingDays}{t('일 남음')}</strong></p>
                <div className="w-full bg-gray-200 rounded-full h-1.5 dark:bg-neutral-800">
                  <div className="bg-indigo-600 h-1.5 rounded-full" style={{ width: `${demandProgress}%` }}></div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 법인 차량 비용 통제 가드 (소득세법 제33조의2) */}
        <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-6 shadow-sm space-y-4">
          <h2 className="text-sm font-extrabold text-gray-900 dark:text-white flex items-center gap-2">
            {t('🚗 법인차량 비용 한도 검증 (소득세법 제33조의2)')}</h2>
          
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-[10px]">
            <div>
              <span className="text-gray-400">{t('차량번호')}</span>
              <input type="text" className="w-full border p-1 rounded bg-transparent mt-0.5" value={vehicleId} onChange={e=>setVehicleId(e.target.value)}/>
            </div>
            <div>
              <span className="text-gray-400">{t('기존 누적비용')}</span>
              <input type="number" className="w-full border p-1 rounded bg-transparent mt-0.5" value={accumCost} onChange={e=>setAccumCost(e.target.value)}/>
            </div>
            <div>
              <span className="text-gray-400">{t('당기 추가지출')}</span>
              <input type="number" className="w-full border p-1 rounded bg-transparent mt-0.5" value={newExpense} onChange={e=>setNewExpense(e.target.value)}/>
            </div>
            <div>
              <span className="text-gray-400">{t('연간 대여료/지출')}</span>
              <input type="number" className="w-full border p-1 rounded bg-transparent mt-0.5" value={annualPayment} onChange={e=>setAnnualPayment(e.target.value)}/>
            </div>
          </div>

          <button onClick={handleCheckVehicleLimits} disabled={loading} className="w-full py-2 bg-indigo-600 text-white rounded text-xs font-bold">
            {t('누적 유지비 & 감가상각 가상 대사 실행')}</button>
          {vehicleResult && (
            <div className="p-3 bg-neutral-50 dark:bg-neutral-850/50 rounded-lg text-xs leading-relaxed">
              {vehicleResult.split('\n').map((line, idx) => <p key={idx}>{line}</p>)}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 근로자 사직에 따른 계약 권한 비차단 자동 이양 (민법 제660조) */}
        <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-6 shadow-sm space-y-4">
          <h2 className="text-sm font-extrabold text-gray-900 dark:text-white flex items-center gap-2">
            <UserMinus className="w-5 h-5 text-indigo-600" /> {t('퇴직 승인 시 계약 권한 자동 이양 (민법 제660조)')}</h2>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-gray-400">{t('퇴사 예정자 사번')}</span>
              <input type="text" className="w-full border p-2 rounded bg-transparent mt-1" value={empId} onChange={e=>setEmpId(e.target.value)}/>
            </div>
            <div>
              <span className="text-gray-400">{t('인수 인계자 사번')}</span>
              <input type="text" className="w-full border p-2 rounded bg-transparent mt-1" value={succId} onChange={e=>setSuccId(e.target.value)}/>
            </div>
          </div>

          <button onClick={handleApproveMigration} disabled={loading} className="w-full py-2 bg-indigo-600 text-white rounded text-xs font-bold">
            {t('사직 최종 승인 및 비차단 자동 이양 실행')}</button>
          {migResult && <p className="text-xs text-indigo-600 dark:text-indigo-400 font-semibold">{migResult}</p>}
        </div>

        {/* AS 완료 자재 비관적 락 차감 시뮬레이션 */}
        <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-6 shadow-sm space-y-4">
          <h2 className="text-sm font-extrabold text-gray-900 dark:text-white flex items-center gap-2">
            <Wrench className="w-5 h-5 text-indigo-600" /> {t('AS 수리 부품 비관적 락 차감 시뮬레이터 (Pessimistic Lock)')}</h2>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-gray-400">{t('자재 코드')}</span>
              <input type="text" className="w-full border p-2 rounded bg-transparent mt-1" value={partId} onChange={e=>setPartId(e.target.value)}/>
            </div>
            <div>
              <span className="text-gray-400">{t('수리 소모 수량')}</span>
              <input type="number" className="w-full border p-2 rounded bg-transparent mt-1" value={deductQty} onChange={e=>setDeductQty(e.target.value)}/>
            </div>
          </div>

          <button onClick={handlePessimisticLockDeduct} disabled={loading} className="w-full py-2 bg-indigo-600 text-white rounded text-xs font-bold">
            {t('비관적 락(SELECT FOR UPDATE) 차감 연동')}</button>
          {lockResult && <p className="text-xs text-indigo-600 dark:text-indigo-400 font-semibold">{lockResult}</p>}
        </div>
      </div>
    </div>
  );
}

export default function AssetsPage() {
    const { t } = useLanguage();
  return (
    <SubscriptionGuard moduleId="finance">
      <Suspense fallback={<div className="p-8 text-center text-gray-500">{t('자산 대시보드 로딩 중...')}</div>}>
        <AssetsContent />
      </Suspense>
    </SubscriptionGuard>
  );
}
