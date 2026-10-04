import React, { useState } from 'react';
import { X } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { useApiClient } from '@/lib/apiClient';
import { toast } from 'react-hot-toast';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import ManualCardFormFields from './manual-card/ManualCardFormFields';
import ModalPortal from '@/components/common/ModalPortal';

interface ManualCardModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function ManualCardModal({ isOpen, onClose }: ManualCardModalProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  
  const [cardNo, setCardNo] = useState('');
  const [approvedAt, setApprovedAt] = useState(new Date().toISOString().slice(0, 16));
  const [merchantName, setMerchantName] = useState('');
  
  const [amount, setAmount] = useState<number | ''>('');
  const [supplyValue, setSupplyValue] = useState<number>(0);
  const [taxValue, setTaxValue] = useState<number>(0);
  
  const [deductibleStatus, setDeductibleStatus] = useState<'DEDUCTIBLE' | 'NON_DEDUCTIBLE'>('DEDUCTIBLE');
  const [categoryRecommendation, setCategoryRecommendation] = useState('복리후생비');

  const handleAmountChange = (val: number) => {
    setAmount(val || '');
    if (val) {
      const supply = Math.round(val / 1.1);
      const tax = val - supply;
      setSupplyValue(supply);
      setTaxValue(tax);
    } else {
      setSupplyValue(0);
      setTaxValue(0);
    }
  };

  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async (payload: any) => {
      const res = await apiFetch("/api/finance/cards/manual", {
        method: "POST",
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        const err = new Error(errorData.error || 'API Error');
        Object.assign(err, { status: res.status });
        throw err;
      }
      return res.json();
    },
    onMutate: async () => {
      onClose();
      toast.loading(t('저장 중... (임시 상태)'), { id: 'card-save-toast' });
      return { previousCardNo: cardNo };
    },
    onError: (err: unknown) => {
      const status = typeof err === 'object' && err !== null && 'status' in err ? (err as { status: unknown }).status : undefined;
      const message = err instanceof Error ? err.message : '';
      if (status === 403) {
        toast.error(message || t('권한이 없습니다.'), { id: 'card-save-toast' });
      } else {
        toast.error(t('저장 중 오류가 발생했습니다. 다시 시도해주세요.'), { id: 'card-save-toast' });
      }
      console.error('Error adding manual card log:', err);
    },
    onSuccess: () => {
      toast.success(t('수동 카드 내역이 성공적으로 등록되었습니다.'), { id: 'card-save-toast' });
      queryClient.invalidateQueries({ queryKey: ['corporate-cards'] });
      
      setCardNo('');
      setMerchantName('');
      setAmount('');
      setSupplyValue(0);
      setTaxValue(0);
      setApprovedAt(new Date().toISOString().slice(0, 16));
      setDeductibleStatus('DEDUCTIBLE');
      setCategoryRecommendation('복리후생비');
    }
  });

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appUser?.company_code || !merchantName.trim() || !amount || Number(amount) <= 0) {
      toast.error(t('가맹점명과 승인금액을 정확히 입력해 주세요.'));
      return;
    }

    const formattedDate = approvedAt.replace('T', ' ') + ':00';
    const idempotencyKey = crypto.randomUUID();

    mutation.mutate({
      company_code: appUser.company_code,
      cardNo,
      approvedAt: formattedDate,
      merchantName: merchantName.trim(),
      amount,
      supplyValue,
      taxValue,
      deductibleStatus,
      categoryRecommendation,
      idempotencyKey
    });
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl w-full max-w-md shadow-2xl border border-neutral-200 dark:border-neutral-800 overflow-hidden animate-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between p-5 border-b border-neutral-100 dark:border-neutral-800">
          <h2 className="text-lg font-black text-neutral-900 dark:text-white">{t('법인카드 지출 수동 등록')}</h2>
          <button onClick={onClose} className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors text-neutral-500">
            <X className="w-5 h-5" />
          </button>
        </div>
        
        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <ManualCardFormFields
            approvedAt={approvedAt}
            setApprovedAt={setApprovedAt}
            merchantName={merchantName}
            setMerchantName={setMerchantName}
            amount={amount}
            handleAmountChange={handleAmountChange}
            supplyValue={supplyValue}
            setSupplyValue={setSupplyValue}
            taxValue={taxValue}
            setTaxValue={setTaxValue}
            deductibleStatus={deductibleStatus}
            setDeductibleStatus={setDeductibleStatus}
            categoryRecommendation={categoryRecommendation}
            setCategoryRecommendation={setCategoryRecommendation}
            cardNo={cardNo}
            setCardNo={setCardNo}
          />
          
          <div className="pt-2">
            <button 
              type="submit" 
              disabled={mutation.isPending} 
              className="w-full py-3 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 font-bold rounded-xl hover:bg-neutral-800 dark:hover:bg-neutral-100 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {mutation.isPending ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 dark:border-neutral-900/30 border-t-white dark:border-t-neutral-900 rounded-full animate-spin" />
                  <span>{t('저장 중...')}</span>
                </>
              ) : t('지출 내역 수동 저장')}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
