import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';

interface ManualCardFormFieldsProps {
  approvedAt: string;
  setApprovedAt: (val: string) => void;
  merchantName: string;
  setMerchantName: (val: string) => void;
  amount: number | '';
  handleAmountChange: (val: number) => void;
  supplyValue: number;
  setSupplyValue: (val: number) => void;
  taxValue: number;
  setTaxValue: (val: number) => void;
  deductibleStatus: 'DEDUCTIBLE' | 'NON_DEDUCTIBLE';
  setDeductibleStatus: (val: 'DEDUCTIBLE' | 'NON_DEDUCTIBLE') => void;
  categoryRecommendation: string;
  setCategoryRecommendation: (val: string) => void;
  cardNo: string;
  setCardNo: (val: string) => void;
}

export default function ManualCardFormFields({
  approvedAt,
  setApprovedAt,
  merchantName,
  setMerchantName,
  amount,
  handleAmountChange,
  supplyValue,
  setSupplyValue,
  taxValue,
  setTaxValue,
  deductibleStatus,
  setDeductibleStatus,
  categoryRecommendation,
  setCategoryRecommendation,
  cardNo,
  setCardNo
}: ManualCardFormFieldsProps) {
  const { t } = useLanguage();

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="manualcardformfields-input-1" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('승인 일시')}</label>
        <input id="manualcardformfields-input-1" 
          type="datetime-local" 
          value={approvedAt} 
          onChange={(e) => setApprovedAt(e.target.value)} 
          required 
          className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2.5 text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none transition" 
        />
      </div>
      <div>
        <label htmlFor="manualcardformfields-input-2" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('가맹점명')}</label>
        <input id="manualcardformfields-input-2" 
          type="text" 
          value={merchantName} 
          onChange={(e) => setMerchantName(e.target.value)} 
          required 
          placeholder={t('가맹점(거래처) 이름을 입력하세요')}
          className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2.5 text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none transition" 
        />
      </div>
      <div>
        <label htmlFor="manualcardformfields-input-3" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('승인 금액 (원)')}</label>
        <input id="manualcardformfields-input-3" 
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
          <label htmlFor="manualcardformfields-input-4" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('공급가액')}</label>
          <input id="manualcardformfields-input-4" 
            type="number" 
            value={supplyValue} 
            onChange={(e) => setSupplyValue(Number(e.target.value) || 0)} 
            className="w-full bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2 text-sm font-mono focus:ring-2 focus:ring-blue-500 outline-none transition" 
          />
        </div>
        <div>
          <label htmlFor="manualcardformfields-input-5" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('부가세')}</label>
          <input id="manualcardformfields-input-5" 
            type="number" 
            value={taxValue} 
            onChange={(e) => setTaxValue(Number(e.target.value) || 0)} 
            className="w-full bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2 text-sm font-mono focus:ring-2 focus:ring-blue-500 outline-none transition" 
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="manualcardformfields-select-6" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('매입세액 공제')}</label>
          <select id="manualcardformfields-select-6" 
            value={deductibleStatus}
            onChange={(e) => setDeductibleStatus(e.target.value as 'DEDUCTIBLE' | 'NON_DEDUCTIBLE')}
            className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2.5 text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none transition appearance-none"
          >
            <option value="DEDUCTIBLE">{t('공제 대상')}</option>
            <option value="NON_DEDUCTIBLE">{t('불공제 대상')}</option>
          </select>
        </div>
        <div>
          <label htmlFor="manualcardformfields-select-7" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('계정과목')}</label>
          <select id="manualcardformfields-select-7" 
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
        <label htmlFor="manualcardformfields-input-8" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('카드 번호 (선택)')}</label>
        <input id="manualcardformfields-input-8" 
          type="text" 
          value={cardNo} 
          onChange={(e) => setCardNo(e.target.value)} 
          placeholder="예: 1234-****-****-5678"
          className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2.5 text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none transition" 
        />
      </div>
    </div>
  );
}
