"use client";

import React, { useState } from "react";
import { useLogisticsPipeline, PipelineOrder, PipelinePurchaseOrder } from "@/hooks/logistics/useLogisticsPipeline";
import { Package, ArrowRight, CheckCircle2, ScanBarcode } from "lucide-react";
import { Button } from "@/components/ui/button";
import ShipmentProcessingModal from "./ShipmentProcessingModal";
import ReceiptInspectionModal from "./ReceiptInspectionModal";
import { useLanguage } from "@/contexts/LanguageContext";

export default function LogisticsPipelineBoard() {
  const { t } = useLanguage();
  const { pendingShipments, pendingReceipts, isLoading } = useLogisticsPipeline();
  
  const [selectedShipment, setSelectedShipment] = useState<PipelineOrder | null>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<PipelinePurchaseOrder | null>(null);

  if (isLoading) {
    return (
      <div className="flex h-[400px] items-center justify-center">
        <div className="animate-pulse text-muted-foreground flex items-center gap-2">
          <Package className="w-5 h-5" />
          <span>{t('실시간 물류 데이터를 불러오는 중입니다...')}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold tracking-tight">{t('통합 물류 파이프라인')}</h2>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></span> {t('실시간 DB 연동 중')}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* 출하 대기 (수주 확정) */}
        <div className="rounded-xl border bg-card text-card-foreground shadow-sm">
          <div className="p-6 pb-4 border-b flex items-center justify-between">
            <h3 className="font-semibold flex items-center gap-2">
              <ArrowRight className="w-4 h-4 text-blue-500" />
              {t('출하 대기열 (수주 확정)')}
            </h3>
            <span className="bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 text-xs font-bold px-2 py-1 rounded-full">
              {pendingShipments.length}{t('건')}
            </span>
          </div>
          <div className="p-6 space-y-4 max-h-[600px] overflow-y-auto">
            {pendingShipments.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <Package className="w-8 h-8 mx-auto mb-3 opacity-20" />
                <p>{t('출하 대기 중인 주문이 없습니다.')}</p>
              </div>
            ) : (
              pendingShipments.map(order => (
                <div key={order.id} className="p-4 rounded-lg border bg-muted/30 hover:bg-muted/50 transition-colors flex items-start justify-between">
                  <div>
                    <div className="font-medium">{order.product_name}</div>
                    <div className="text-sm text-muted-foreground mt-1">{t('고객사')}: {order.client_name}</div>
                    <div className="text-xs text-muted-foreground mt-1">{t('수량')}: {order.quantity} EA</div>
                  </div>
                  <Button size="sm" variant="outline" className="gap-2" onClick={() => setSelectedShipment(order)}>
                    <ScanBarcode className="w-4 h-4" /> {t('출하 처리')}
                  </Button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* 입고/검수 대기 (발주 확정/도착) */}
        <div className="rounded-xl border bg-card text-card-foreground shadow-sm">
          <div className="p-6 pb-4 border-b flex items-center justify-between">
            <h3 className="font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              {t('입고/검수 대기열 (발주 도착)')}
            </h3>
            <span className="bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 text-xs font-bold px-2 py-1 rounded-full">
              {pendingReceipts.length}{t('건')}
            </span>
          </div>
          <div className="p-6 space-y-4 max-h-[600px] overflow-y-auto">
            {pendingReceipts.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <Package className="w-8 h-8 mx-auto mb-3 opacity-20" />
                <p>{t('검수 대기 중인 물품이 없습니다.')}</p>
              </div>
            ) : (
              pendingReceipts.map(po => (
                <div key={po.id} className="p-4 rounded-lg border bg-muted/30 hover:bg-muted/50 transition-colors flex items-start justify-between">
                  <div>
                    <div className="font-medium">{po.product_name}</div>
                    <div className="text-sm text-muted-foreground mt-1">{t('공급사')}: {po.supplier_name}</div>
                    <div className="text-xs text-muted-foreground mt-1">{t('도착 수량')}: {po.order_quantity} EA</div>
                  </div>
                  <Button size="sm" variant="default" className="gap-2" onClick={() => setSelectedReceipt(po)}>
                    {t('검수 및 입고')}
                  </Button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {selectedShipment && (
        <ShipmentProcessingModal 
          isOpen={!!selectedShipment} 
          onClose={() => setSelectedShipment(null)} 
          order={selectedShipment} 
        />
      )}
      
      {selectedReceipt && (
        <ReceiptInspectionModal 
          isOpen={!!selectedReceipt} 
          onClose={() => setSelectedReceipt(null)} 
          po={selectedReceipt} 
        />
      )}
    </div>
  );
}
