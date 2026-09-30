"use client";

import React from "react";
import { X, ScanText, HelpCircle } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useApiClient } from "@/lib/apiClient";
import { toast } from "sonner";
import { useOcrPreview } from "@/hooks/useOcrPreview";
import { useCoinConfirm } from "@/contexts/CoinConfirmContext";
import TaxOcrPreviewPane from "./tax/TaxOcrPreviewPane";
import TaxInvoiceForm from "./tax/TaxInvoiceForm";
import ModalPortal from "@/components/common/ModalPortal";

interface TaxModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  invoiceType: "매출" | "매입";
  setInvoiceType: (type: "매출" | "매입") => void;
  client: string;
  setClient: (val: string) => void;
  supplyAmount: number | "";
  setSupplyAmount: (val: number | "") => void;
  isSubmitting: boolean;
}

export default function TaxModal({
  isOpen,
  onClose,
  onSubmit,
  invoiceType,
  setInvoiceType,
  client,
  setClient,
  supplyAmount,
  setSupplyAmount,
  isSubmitting,
}: TaxModalProps) {
  const { t } = useLanguage();
  const apiFetch = useApiClient();
  const { previewUrl, fileType, zoomLevel, rotation, createPreview, clearPreview, handleZoomIn, handleZoomOut, handleRotate } = useOcrPreview();
  const { requestPayment } = useCoinConfirm();

  const handleClose = () => {
    clearPreview();
    onClose();
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(e);
  };

  const handleOcrFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputElement = e.target;
    const file = inputElement.files?.[0];
    if (!file) return;
    
    const isConfirmed = await requestPayment(10, '세금계산서 OCR 스캔');
    if (!isConfirmed) {
      inputElement.value = '';
      return;
    }
    
    createPreview(file);
    
    toast.loading('세금계산서를 스캔하는 중입니다...', { id: 'tax-ocr-loading' });
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('companyCode', 'temp_code'); 
      const res = await apiFetch('/api/finance/tax/ocr', {
        method: 'POST',
        headers: {
          'Idempotency-Key': crypto.randomUUID()
        },
        body: formData
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'OCR failed');
      if (data.data?.client_name) setClient(data.data.client_name);
      if (data.data?.supply_amount) setSupplyAmount(data.data.supply_amount);
      toast.success('세금계산서 스캔이 완료되었습니다.', { id: 'tax-ocr-loading' });
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || '스캔 중 오류가 발생했습니다.', { id: 'tax-ocr-loading' });
    } finally {
      inputElement.value = '';
    }
  };

  if (!isOpen) return null;

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className={`bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 w-full shadow-2xl space-y-4 transition-all duration-300 ${previewUrl ? 'max-w-4xl' : 'max-w-md'}`}>
        <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-3">
          <div className="flex items-center gap-2">
            <h3 className="font-extrabold text-lg text-neutral-900 dark:text-white">{t('신규 세금계산서 발급')}</h3>
            <div className="flex items-center gap-1">
              <label className="px-2 py-1 bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-900/30 dark:text-blue-400 border border-blue-200 dark:border-blue-800 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors shadow-sm">
                <ScanText className="w-3 h-3" />
                {t('OCR 스캔')}
                <input 
                  type="file" 
                  accept="image/*" 
                  capture="environment" 
                  className="hidden" 
                  onChange={handleOcrFileChange}
                />
              </label>
              <div className="group relative">
                <HelpCircle className="w-4 h-4 text-neutral-400 cursor-help" />
                <div className="absolute left-1/2 -translate-x-1/2 top-full mt-2 w-48 bg-neutral-900 text-white text-xs p-2 rounded-lg opacity-0 group-hover:opacity-100 transition pointer-events-none z-10 text-center font-normal">
                  {t('단순 스캔 및 텍스트 분석은 1회당 10코인이 차감됩니다. (이미지 미저장)')}
                </div>
              </div>
            </div>
          </div>
          <button 
            onClick={handleClose}
            className="p-1 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className={`flex flex-col ${previewUrl ? 'md:flex-row gap-6' : ''}`}>
          {previewUrl && (
            <TaxOcrPreviewPane
              previewUrl={previewUrl}
              fileType={fileType}
              zoomLevel={zoomLevel}
              rotation={rotation}
              handleZoomIn={handleZoomIn}
              handleZoomOut={handleZoomOut}
              handleRotate={handleRotate}
            />
          )}

          <div className={`w-full ${previewUrl ? 'md:w-1/2' : ''}`}>
            <TaxInvoiceForm
              onSubmit={handleFormSubmit}
              onCancel={handleClose}
              invoiceType={invoiceType}
              setInvoiceType={setInvoiceType}
              client={client}
              setClient={setClient}
              supplyAmount={supplyAmount}
              setSupplyAmount={setSupplyAmount}
              isSubmitting={isSubmitting}
            />
          </div>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
