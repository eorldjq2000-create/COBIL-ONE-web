import React, { useState } from 'react';
import { X } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'react-hot-toast';
import { useMutation, useQueryClient } from '@tanstack/react-query';

interface ManualCardModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function ManualCardModal({ isOpen, onClose }: ManualCardModalProps) {
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  
  const [cardNo, setCardNo] = useState('');
  const [approvedAt, setApprovedAt] = useState(new Date().toISOString().slice(0, 16));
  const [merchantName, setMerchantName] = useState('');
  
  const [amount, setAmount] = useState<number | ''>('');
  const [supplyValue, setSupplyValue] = useState<number>(0);
  const [taxValue, setTaxValue] = useState<number>(0);
  
  const [deductibleStatus, setDeductibleStatus] = useState<'DEDUCTIBLE' | 'NON_DEDUCTIBLE'>('DEDUCTIBLE');
  const [categoryRecommendation, setCategoryRecommendation] = useState('복리후생비');
  
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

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
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error("로그인이 필요합니다.");

      const res = await fetch("/api/finance/cards/manual", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || 'API Error');
      }
      return res.json();
    },
    onMutate: async (newCard) => {
      // 낙관적 업데이트 시작 전 모달 즉시 닫기
      onClose();
      
      // 사용자에게 시각적 임시 상태 알림
      toast.loading(t('저장 중... (임시 상태)'), { id: 'card-save-toast' });
      
      // 필요 시 기존 캐시 스냅샷 저장
      return { previousCardNo: cardNo };
    },
    onError: (err, newCard, context) => {
      // 롤백 및 에러 표출
      toast.error(t('저장 중 오류가 발생했습니다. 다시 시도해주세요.'), { id: 'card-save-toast' });
      console.error('Error adding manual card log:', err);
    },
    onSuccess: () => {
      toast.success(t('수동 카드 내역이 성공적으로 등록되었습니다.'), { id: 'card-save-toast' });
      // 강제 갱신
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appUser?.company_code || !merchantName.trim() || !amount || Number(amount) <= 0) {
      toast.error(t('가맹점명과 승인금액을 정확히 입력해 주세요.'));
      return;
    }

    const formattedDate = approvedAt.replace('T', ' ') + ':00';
    const idempotencyKey = crypto.randomUUID();

    mutation.mutate({
      companyCode: appUser.company_code,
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl w-full max-w-md shadow-2xl border border-neutral-200 dark:border-neutral-800 overflow-hidden animate-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between p-5 border-b border-neutral-100 dark:border-neutral-800">
          <h2 className="text-lg font-black text-neutral-900 dark:text-white">{t('법인카드 지출 수동 등록')}</h2>
          <button onClick={onClose} className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors text-neutral-500">
            <X className="w-5 h-5" />
          </button>
        </div>
        
        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-neutral-500 mb-1.5">{t('승인 일시')}</label>
              <input 
                type="datetime-local" 
                value={approvedAt} 
                onChange={(e) => setApprovedAt(e.target.value)} 
                required 
                className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2.5 text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none transition" 
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-neutral-500 mb-1.5">{t('가맹점명')}</label>
              <input 
                type="text" 
                value={merchantName} 
                onChange={(e) => setMerchantName(e.target.value)} 
                required 
                placeholder={t('가맹점(거래처) 이름을 입력하세요')}
                className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2.5 text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none transition" 
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-neutral-500 mb-1.5">{t('승인 금액 (원)')}</label>
              <input 
                type="number" 
                value={amount} 
                onChange={(e) => handleAmountChange(Number(e.target.value))} 
                required 
                placeholder="0"
                min="1"
                className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2.5 text-sm font-bold font-mono focus:ring-2 focus:ring-blue-500 outline-none transition" 
              />
            </div>
            
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-neutral-500 mb-1.5">{t('공급가액')}</label>
                <input 
                  type="number" 
                  value={supplyValue} 
                  onChange={(e) => setSupplyValue(Number(e.target.value) || 0)} 
                  className="w-full bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2 text-sm font-mono focus:ring-2 focus:ring-blue-500 outline-none transition" 
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-neutral-500 mb-1.5">{t('부가세')}</label>
                <input 
                  type="number" 
                  value={taxValue} 
                  onChange={(e) => setTaxValue(Number(e.target.value) || 0)} 
                  className="w-full bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2 text-sm font-mono focus:ring-2 focus:ring-blue-500 outline-none transition" 
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-neutral-500 mb-1.5">{t('매입세액 공제')}</label>
                <select 
                  value={deductibleStatus}
                  onChange={(e) => setDeductibleStatus(e.target.value as 'DEDUCTIBLE' | 'NON_DEDUCTIBLE')}
                  className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2.5 text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none transition appearance-none"
                >
                  <option value="DEDUCTIBLE">{t('공제 대상')}</option>
                  <option value="NON_DEDUCTIBLE">{t('불공제 대상')}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-neutral-500 mb-1.5">{t('계정과목')}</label>
                <select 
                  value={categoryRecommendation}
                  onChange={(e) => setCategoryRecommendation(e.target.value)}
                  className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2.5 text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none transition appearance-none"
                >
                  <option value="복리후생비">{t('복리후생비 (식대 등)')}</option>
                  <option value="여비교통비">{t('여비교통비 (택시 등)')}</option>
                  <option value="소모품비">{t('소모품비 (비품 등)')}</option>
                  <option value="접대비">{t('접대비 (거래처 등)')}</option>
                  <option value="지급수수료">{t('지급수수료 (서비스비 등)')}</option>
                  <option value="기타">{t('기타 지출')}</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-neutral-500 mb-1.5">{t('카드 번호 (선택)')}</label>
              <input 
                type="text" 
                value={cardNo} 
                onChange={(e) => setCardNo(e.target.value)} 
                placeholder="예: 1234-****-****-5678"
                className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2.5 text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none transition" 
              />
            </div>
          </div>
          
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
  );
}
