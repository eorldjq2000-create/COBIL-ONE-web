"use client";

import { useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { ClipboardList, X } from "lucide-react";
import ModalPortal from "@/components/common/ModalPortal";
import { toast } from "sonner";

interface NewClaimModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: {
    order_number: string;
    item_name: string;
    defect_qty: number;
    reason: string;
  }) => Promise<boolean>;
}

export function NewClaimModal({
  isOpen,
  onClose,
  onSubmit
}: NewClaimModalProps) {
  const { t } = useLanguage();
  const [orderNo, setOrderNo] = useState("");
  const [itemName, setItemName] = useState("");
  const [defectQty, setDefectQty] = useState(1);
  const [reason, setReason] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleCreate = async () => {
    if (isSubmitting) return;

    if (!orderNo.trim()) {
      toast.error(t("발주서 번호를 입력해주세요."));
      return;
    }
    if (!itemName.trim()) {
      toast.error(t("불량 자재명을 입력해주세요."));
      return;
    }
    if (defectQty <= 0) {
      toast.error(t("결함 수량은 1개 이상이어야 합니다."));
      return;
    }
    if (!reason.trim()) {
      toast.error(t("구체적인 불량 사유를 입력해주세요."));
      return;
    }

    setIsSubmitting(true);
    try {
      const ok = await onSubmit({
        order_number: orderNo.trim(),
        item_name: itemName.trim(),
        defect_qty: defectQty,
        reason: reason.trim()
      });
      if (ok) {
        onClose();
        setOrderNo("");
        setItemName("");
        setDefectQty(1);
        setReason("");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-[32px] border border-white/20 shadow-2xl w-full max-w-md p-6 relative overflow-hidden transition-all scale-100">
        <button 
          onClick={onClose}
          className="absolute top-4 right-4 p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full"
        >
          <X className="w-5 h-5 text-slate-400" />
        </button>

        <div className="flex items-center space-x-3 mb-6">
          <ClipboardList className="w-6 h-6 text-rose-500" />
          <h3 className="text-lg font-bold">{t('결함 자재 클레임 상신')}</h3>
        </div>

        <div className="space-y-4 mb-6">
          <div>
            <label htmlFor="newclaimmodal-input-1" className="block text-xs font-semibold text-slate-400 mb-1.5">{t('발주서 번호')}</label>
            <input id="newclaimmodal-input-1"
              type="text"
              value={orderNo}
              onChange={(e) => setOrderNo(e.target.value)}
              placeholder={t('예: PO-2026-001')}
              className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-xl px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="newclaimmodal-input-2" className="block text-xs font-semibold text-slate-400 mb-1.5">{t('불량 자재명')}</label>
            <input id="newclaimmodal-input-2"
              type="text"
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder={t('예: 실리콘 마감링')}
              className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-xl px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="newclaimmodal-input-3" className="block text-xs font-semibold text-slate-400 mb-1.5">{t('결함 수량')}</label>
            <input id="newclaimmodal-input-3"
              type="number"
              min={1}
              value={defectQty}
              onChange={(e) => setDefectQty(Number(e.target.value))}
              className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-xl px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="newclaimmodal-textarea-4" className="block text-xs font-semibold text-slate-400 mb-1.5">{t('구체적인 불량 사유')}</label>
            <textarea id="newclaimmodal-textarea-4"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t('자재 크랙 결함 발생...')}
              rows={3}
              className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-xl px-3 py-2 text-sm"
            />
          </div>
        </div>

        <button
          onClick={handleCreate}
          disabled={isSubmitting}
          className="w-full py-3 bg-rose-600 hover:bg-rose-700 disabled:bg-slate-400 text-white rounded-xl font-bold flex items-center justify-center space-x-1.5 shadow-md shadow-rose-600/10 transition-colors text-sm disabled:cursor-not-allowed"
        >
          <span>{isSubmitting ? t('클레임 제출 중...') : t('클레임 제출')}</span>
        </button>
      </div>
    </div>
    </ModalPortal>
  );
}
