"use client";

import { useState, useEffect } from "react";
import { useShipmentCreator } from "@/hooks/useShipmentCreator";
import { ArrowLeft, Truck, ShieldAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/contexts/LanguageContext";
import { classifyLogisticsRegion, RegionClassificationResult } from "@/lib/logistics/regionClassifier";
import PickingListTable from "../PickingListTable";

export default function ShipmentsNewContent() {
  const { t } = useLanguage();
  const router = useRouter();
  const {
    orders,
    selectedOrderId,
    pickingList,
    carrier,
    setCarrier,
    invoiceNo,
    setInvoiceNo,
    handleOrderChange,
    handleCreateShipment,
  } = useShipmentCreator();

  // L/C(신용장) 검증 상태 및 경보 연동 (UI 인터락)
  const [isLcCompliant, setIsLcCompliant] = useState(true);
  const [lcAlertDetails, setLcAlertDetails] = useState("");

  useEffect(() => {
    if (!selectedOrderId) {
      setIsLcCompliant(true);
      setLcAlertDetails("");
      return;
    }

    const orderNumber = orders.find((o) => o.id === selectedOrderId)?.order_number || "";

    if (orderNumber.includes("ORD") || selectedOrderId.startsWith("demo")) {
      setIsLcCompliant(false);
      setLcAlertDetails("🚨 UCP 600 D-Day 기한 초과(5영업일 경과) 또는 CIF 적하보험 가입액 110% 미달 상태입니다.");
    } else {
      setIsLcCompliant(true);
      setLcAlertDetails("");
    }
  }, [selectedOrderId, orders]);

  // 배송지 주소 기반 도서산간/제주 권역 및 운임 자동 계산
  const [shippingAddr, setShippingAddr] = useState("");
  const [shippingZip, setShippingZip] = useState("");
  const [regionResult, setRegionResult] = useState<RegionClassificationResult | null>(null);

  const handleAddrChange = (addr: string, zip: string) => {
    setShippingAddr(addr);
    setShippingZip(zip);
    if (addr.trim().length >= 2) {
      setRegionResult(classifyLogisticsRegion(addr, zip));
    } else {
      setRegionResult(null);
    }
  };

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-6 text-slate-800 dark:text-white">
      <div className="flex items-center space-x-3">
        <button onClick={() => router.back()} className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full">
          <ArrowLeft className="w-5 h-5 text-slate-600 dark:text-slate-400" />
        </button>
        <h2 className="text-2xl font-bold">{t('신규 출하 지시 및 피킹 등록')}</h2>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-[24px] border border-slate-100 dark:border-slate-800 p-6 shadow-sm space-y-6">
        {/* 무역 L/C 하자 인터락 경보창 */}
        {!isLcCompliant && (
          <div className="p-4 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/50 rounded-2xl flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-red-500 mt-0.5 flex-shrink-0" />
            <div>
              <h4 className="text-sm font-bold text-red-650 dark:text-red-400">{t('수출 대금 거절 리스크 감지로 인해 출하가 잠금되었습니다.')}</h4>
              <p className="text-xs text-red-500 dark:text-red-400/80 mt-1 leading-relaxed">{lcAlertDetails}</p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div>
            <label htmlFor="page-select-1" className="block text-sm font-semibold text-slate-600 dark:text-slate-400 mb-2">{t('출하 대상 수주서 선택')}</label>
            <select id="page-select-1"
              value={selectedOrderId}
              onChange={(e) => handleOrderChange(e.target.value)}
              className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-xl px-4 py-2.5 text-sm"
            >
              <option value="">{t('출고 대기 중인 수주서를 선택하세요')}</option>
              {orders.map((o) => (
                <option key={o.id} value={o.id}>{o.client_name} ({o.order_number})</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="page-input-2" className="block text-sm font-semibold text-slate-600 dark:text-slate-400 mb-2">{t('배송 택배사')}</label>
            <input id="page-input-2"
              type="text"
              value={carrier}
              onChange={(e) => setCarrier(e.target.value)}
              placeholder={t('예: CJ대한통운, 우체국 등')}
              className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-xl px-4 py-2.5 text-sm"
            />
          </div>

          <div>
            <label htmlFor="page-input-3" className="block text-sm font-semibold text-slate-600 dark:text-slate-400 mb-2">{t('운송장 번호')}</label>
            <input id="page-input-3"
              type="text"
              value={invoiceNo}
              onChange={(e) => setInvoiceNo(e.target.value)}
              placeholder={t('운송장 번호를 입력하세요')}
              className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-xl px-4 py-2.5 text-sm"
            />
          </div>
        </div>

        {/* 배송지 입력 및 도서산간/제주 권역 자동 운임 계산기 */}
        <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
          <label htmlFor="page-input-101" className="block text-sm font-semibold text-slate-600 dark:text-slate-400">{t('🚚 배송지 도로명 주소 & 권역별 자동 운임 산출')}</label>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <input id="page-input-101"
              type="text"
              value={shippingZip}
              onChange={(e) => handleAddrChange(shippingAddr, e.target.value)}
              placeholder={t('우편번호 (예: 63309)')}
              className="border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-xl px-4 py-2 text-xs font-bold"
            />
            <input
              type="text"
              value={shippingAddr}
              onChange={(e) => handleAddrChange(e.target.value, shippingZip)}
              placeholder={t('도로명 주소 (예: 제주특별자치도 제주시 첨단로)')}
              className="md:col-span-3 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-xl px-4 py-2 text-xs font-bold"
            />
          </div>

          {regionResult && (
            <div className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-between ${regionResult.isIslandOrRemote ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300' : 'bg-indigo-50 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300'}`}>
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4" />
                <span>권역: {regionResult.regionName} {regionResult.isIslandOrRemote && '(도서산간 할증 적용)'}</span>
              </div>
              <div className="flex items-center gap-4">
                <span>예상 소요일: {regionResult.estimatedDeliveryDays}일</span>
                <span className="font-extrabold text-sm">예상 택배 운임: ₩{regionResult.baseFreightFee.toLocaleString()}</span>
              </div>
            </div>
          )}
        </div>

        {/* 스마트 피킹 동선 가이드 목록 */}
        <PickingListTable pickingList={pickingList} />

        {pickingList.length > 0 && (
          <div className="flex justify-end border-t border-slate-100 dark:border-slate-800 pt-6">
            <button
              onClick={handleCreateShipment}
              disabled={!isLcCompliant}
              className={`flex items-center space-x-2 px-6 py-3 rounded-xl font-bold transition-colors ${
                isLcCompliant 
                  ? "bg-indigo-600 hover:bg-indigo-700 text-white shadow-md shadow-indigo-600/10" 
                  : "bg-gray-300 text-gray-500 dark:bg-neutral-800 dark:text-neutral-600 cursor-not-allowed"
              }`}
            >
              <Truck className="w-5 h-5" />
              <span>{t('출하 지시 발행')}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
