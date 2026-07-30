"use client";

import React from "react";
import { X, ScanText, HelpCircle, ZoomIn, ZoomOut, RotateCw } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { auth } from "@/lib/firebase";
import { toast } from "sonner";
import { useOcrPreview } from "@/hooks/useOcrPreview";
import { useCoinConfirm } from "@/contexts/CoinConfirmContext";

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
  const { t, formatCurrency } = useLanguage();
  const { previewUrl, fileType, zoomLevel, rotation, createPreview, clearPreview, handleZoomIn, handleZoomOut, handleRotate } = useOcrPreview();
  const { requestPayment } = useCoinConfirm();

  const handleClose = () => {
    clearPreview();
    onClose();
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(e);
    // clearPreview will be called on unmount when modal closes, 
    // or we can call it here if needed, but usually parent closes modal.
  };

  if (!isOpen) return null;

  return (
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
                  onChange={async (e) => {
                    const inputElement = e.target;
                    const file = inputElement.files?.[0];
                    if (!file) return;
                    
                    const isConfirmed = await requestPayment(10, '세금계산서 OCR 스캔');
                    if (!isConfirmed) {
                      inputElement.value = '';
                      return;
                    }
                    
                    createPreview(file);
                    
                    const loadingToast = toast.loading('세금계산서를 스캔하는 중입니다...', { id: 'tax-ocr-loading' });
                    try {
                      const token = await auth.currentUser?.getIdToken();
                      const formData = new FormData();
                      formData.append('file', file);
                      // Pass a dummy companyCode if required by backend, or let backend extract from token if possible
                      formData.append('companyCode', 'temp_code'); 
                      const res = await fetch('/api/finance/tax/ocr', {
                        method: 'POST',
                        headers: {
                          'Authorization': `Bearer ${token}`,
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
                  }} 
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
            <div className="w-full md:w-1/2 flex flex-col gap-2 max-h-[250px] md:max-h-[600px] rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-950 relative overflow-hidden group md:sticky md:top-0">
              <div className="absolute top-2 right-2 z-10 flex items-center gap-1 bg-white/90 dark:bg-neutral-900/90 backdrop-blur-sm p-1 rounded-lg shadow-sm opacity-0 group-hover:opacity-100 transition-opacity">
                <button type="button" onClick={handleZoomIn} className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-md text-neutral-600 dark:text-neutral-300"><ZoomIn className="w-4 h-4" /></button>
                <button type="button" onClick={handleZoomOut} className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-md text-neutral-600 dark:text-neutral-300"><ZoomOut className="w-4 h-4" /></button>
                <button type="button" onClick={handleRotate} className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-md text-neutral-600 dark:text-neutral-300"><RotateCw className="w-4 h-4" /></button>
              </div>
              <div className="w-full h-full overflow-auto flex items-center justify-center custom-scrollbar">
                {fileType === 'pdf' ? (
                  <iframe src={previewUrl} className="w-full h-[600px] border-0" />
                ) : (
                  <img 
                    src={previewUrl} 
                    alt="Preview" 
                    style={{ transform: `scale(${zoomLevel}) rotate(${rotation}deg)`, transformOrigin: 'center' }} 
                    className="max-w-none transition-transform duration-200"
                  />
                )}
              </div>
            </div>
          )}

          <div className={`w-full ${previewUrl ? 'md:w-1/2' : ''}`}>
            <form onSubmit={handleFormSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-neutral-600 dark:text-neutral-400 mb-1">{t('구분')}</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setInvoiceType("매출")}
                className={`py-2 rounded-xl text-xs font-bold transition ${
                  invoiceType === "매출" ? "bg-blue-600 text-white shadow" : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300"
                }`}
              >
                {t('매출 세금계산서')}
              </button>
              <button
                type="button"
                onClick={() => setInvoiceType("매입")}
                className={`py-2 rounded-xl text-xs font-bold transition ${
                  invoiceType === "매입" ? "bg-purple-600 text-white shadow" : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300"
                }`}
              >
                {t('매입 세금계산서')}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-neutral-600 dark:text-neutral-400 mb-1">{t('거래처명')}</label>
            <input
              type="text"
              required
              value={client}
              onChange={(e) => setClient(e.target.value)}
              placeholder={t('거래처 회사명 입력')}
              className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-neutral-600 dark:text-neutral-400 mb-1">{t('공급가액 (원)')}</label>
            <input
              type="number"
              required
              min={1}
              value={supplyAmount}
              onChange={(e) => setSupplyAmount(e.target.value === "" ? "" : Number(e.target.value))}
              placeholder={t('공급가액 입력')}
              className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
            />
            {supplyAmount && Number(supplyAmount) > 0 && (
              <p className="text-xs text-neutral-500 mt-1">
                {t('부가세(10%)')}: {formatCurrency(Math.round(Number(supplyAmount) * 0.1))} / {t('합계')}: {formatCurrency(Math.round(Number(supplyAmount) * 1.1))}
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 text-xs font-bold text-neutral-600 dark:text-neutral-300 bg-neutral-100 dark:bg-neutral-800 rounded-xl hover:bg-neutral-200"
            >
              {t('취소')}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow disabled:opacity-50"
            >
              {isSubmitting ? t('발급 중...') : t('전자세금계산서 발급')}
            </button>
          </div>
        </form>
        </div>
      </div>
    </div>
  </div>
  );
}
