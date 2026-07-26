"use client";

import React, { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { PipelineOrder, useLogisticsPipeline } from "@/hooks/logistics/useLogisticsPipeline";
import { PackageOpen, ArrowRight, ScanBarcode, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  order: PipelineOrder;
}

export default function ShipmentProcessingModal({ isOpen, onClose, order }: Props) {
  const { t } = useLanguage();
  const { processShipment } = useLogisticsPipeline();
  const [isProcessing, setIsProcessing] = useState(false);
  const [barcode, setBarcode] = useState("");

  const handleShip = async () => {
    setIsProcessing(true);
    await processShipment(order.id);
    setIsProcessing(false);
    onClose();
  };

  const handleSimulateScan = () => {
    // 임시: 바코드 스캔 시뮬레이션
    setBarcode(`PKG-${order.product_id}-${Math.floor(Math.random() * 10000)}`);
    toast.success(t("바코드 스캔 완료"));
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[450px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PackageOpen className="w-5 h-5 text-blue-500" />
            {t('출하 처리')}
          </DialogTitle>
          <DialogDescription>
            {t('주문 내역을 확인하고 바코드를 스캔하여 출하를 확정하세요.')}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-4">
          <div className="flex flex-col gap-2 p-4 bg-muted/50 rounded-lg text-sm">
            <div className="flex justify-between items-center">
              <span className="text-muted-foreground">{t('고객사')}</span>
              <span className="font-medium text-foreground">{order.client_name}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-muted-foreground">{t('품목명')}</span>
              <span className="font-medium text-foreground">{order.product_name}</span>
            </div>
            <div className="flex justify-between items-center border-t border-border pt-2 mt-2">
              <span className="text-muted-foreground font-bold">{t('출하 수량')}</span>
              <span className="font-bold text-blue-600 dark:text-blue-400">{order.quantity} EA</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" className="w-full flex gap-2" onClick={handleSimulateScan}>
              <ScanBarcode className="w-4 h-4" /> {t('패키징 바코드 스캔')}
            </Button>
          </div>

          {barcode && (
            <div className="text-center p-2 bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-400 rounded text-sm font-mono flex items-center justify-center gap-2">
              <CheckCircle2 className="w-4 h-4" /> {barcode}
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={onClose} disabled={isProcessing}>
            {t('취소')}
          </Button>
          <Button variant="default" onClick={handleShip} disabled={isProcessing || !barcode} className="gap-2">
            <ArrowRight className="w-4 h-4" /> {t('출하 확정 (재고 차감 대기)')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}


