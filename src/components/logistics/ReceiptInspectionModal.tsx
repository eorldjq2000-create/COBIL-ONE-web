"use client";

import React, { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PipelinePurchaseOrder, useLogisticsPipeline } from "@/hooks/logistics/useLogisticsPipeline";
import { ClipboardCheck, CheckCircle2, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  po: PipelinePurchaseOrder;
}

export default function ReceiptInspectionModal({ isOpen, onClose, po }: Props) {
  const { t } = useLanguage();
  const { processReceiptAndInspection } = useLogisticsPipeline();
  const [isProcessing, setIsProcessing] = useState(false);
  
  const [passedQty, setPassedQty] = useState<number>(po.order_quantity);
  const [failedQty, setFailedQty] = useState<number>(0);

  const handleProcess = async () => {
    if (passedQty + failedQty !== po.order_quantity) {
      toast.error(t("합격 수량과 불량 수량의 합이 총 입고 수량과 일치해야 합니다."));
      return;
    }

    setIsProcessing(true);
    await processReceiptAndInspection(po, passedQty, failedQty);
    setIsProcessing(false);
    onClose();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[450px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ClipboardCheck className="w-5 h-5 text-emerald-500" />
            {t('검수 및 입고 처리')}
          </DialogTitle>
          <DialogDescription>
            {t('도착한 물품의 수량과 품질을 검수하고 재고에 반영합니다.')}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-6 py-4">
          <div className="flex flex-col gap-2 p-4 bg-muted/50 rounded-lg text-sm">
            <div className="flex justify-between items-center">
              <span className="text-muted-foreground">{t('공급사')}</span>
              <span className="font-medium text-foreground">{po.supplier_name}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-muted-foreground">{t('품목명')}</span>
              <span className="font-medium text-foreground">{po.product_name}</span>
            </div>
            <div className="flex justify-between items-center border-t border-border pt-2 mt-2">
              <span className="text-muted-foreground font-bold">{t('도착 수량')}</span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400">{po.order_quantity} EA</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label htmlFor="receiptinspectionmodal-Input-1" className="flex items-center gap-1 text-emerald-600 font-medium text-sm">
                <CheckCircle2 className="w-4 h-4" /> {t('양품 (합격)')}
              </label>
              <Input id="receiptinspectionmodal-Input-1" 
                type="number" 
                min={0} 
                max={po.order_quantity}
                value={passedQty} 
                onChange={(e) => {
                  const val = parseInt(e.target.value) || 0;
                  setPassedQty(val);
                  setFailedQty(po.order_quantity - val);
                }}
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="receiptinspectionmodal-Input-2" className="flex items-center gap-1 text-red-500 font-medium text-sm">
                <AlertTriangle className="w-4 h-4" /> {t('불량 (반품대기)')}
              </label>
              <Input id="receiptinspectionmodal-Input-2" 
                type="number" 
                min={0} 
                max={po.order_quantity}
                value={failedQty} 
                onChange={(e) => {
                  const val = parseInt(e.target.value) || 0;
                  setFailedQty(val);
                  setPassedQty(po.order_quantity - val);
                }}
              />
            </div>
          </div>
          
          <p className="text-xs text-muted-foreground bg-blue-50 dark:bg-blue-900/20 p-2 rounded">
            ℹ️ {t('양품 수량만큼 시스템')} <b>{t('재고(Inventory)')}</b>{t('가 즉시 증분')} (+{passedQty}) {t('처리됩니다.')}
          </p>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={onClose} disabled={isProcessing}>
            {t('취소')}
          </Button>
          <Button variant="default" onClick={handleProcess} disabled={isProcessing} className="bg-emerald-600 hover:bg-emerald-700 text-white">
            {t('검수 완료 및 입고')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
