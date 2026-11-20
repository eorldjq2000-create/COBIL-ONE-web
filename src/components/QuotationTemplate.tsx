"use client";

import React from 'react';
import { useLanguage } from "@/contexts/LanguageContext";

interface QuotationProps {
  companyName: string;
  selectedModules: any[];
  basePrice: number;
  discountAmount: number;
  finalPrice: number;
}

export function QuotationTemplate({ companyName, selectedModules, basePrice, discountAmount, finalPrice }: QuotationProps) {
    const { t, formatCurrency } = useLanguage();
  const today = new Date().toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' });

  return (
    <div id="quotation-pdf-template" className="bg-white p-12 w-[800px] text-black" style={{ position: 'absolute', left: '-9999px', top: '-9999px' }}>
      <div className="flex justify-between items-start mb-12">
        <div>
          <h1 className="text-4xl font-extrabold mb-4">{t('견 적 서')}</h1>
          <p className="text-lg">{t('수신:')}<strong>{companyName}</strong> {t('귀하')}</p>
          <p className="text-sm text-neutral-600 mt-1">{t('견적일:')}{today}</p>
        </div>
        <div className="text-right text-sm">
          <p className="font-bold text-lg mb-2">{t('코빌(COBIL)')}</p>
          <p>{t('사업자등록번호: 143-29-02140')}</p>
          <p>{t('대표자명: 정지우')}</p>
          <p>{t('주소: 부산광역시 사상구 백양대로 880')}</p>
          <p>{t('이메일: codingbuilder@cobil.kr')}</p>
        </div>
      </div>

      <div className="mb-8">
        <p className="text-lg font-bold mb-2">{t('총 견적 금액:')}<span className="text-2xl text-blue-600">{formatCurrency(finalPrice)}</span> {t('(VAT 별도/월)')}</p>
        <p className="text-sm text-neutral-500">{t('아래와 같이 COBIL ERP 구독 서비스에 대한 견적을 제출합니다.')}</p>
      </div>

      <table className="w-full border-collapse border border-neutral-300 mb-8">
        <thead>
          <tr className="bg-neutral-100">
            <th className="border border-neutral-300 p-3 text-left">{t('품목 (모듈명)')}</th>
            <th className="border border-neutral-300 p-3 text-center">{t('단위')}</th>
            <th className="border border-neutral-300 p-3 text-right">{t('공급가액 (월)')}</th>
          </tr>
        </thead>
        <tbody>
          {selectedModules.map((mod, i) => (
            <tr key={i}>
              <td className="border border-neutral-300 p-3">{mod.name}</td>
              <td className="border border-neutral-300 p-3 text-center">{t('1식')}</td>
              <td className="border border-neutral-300 p-3 text-right">{formatCurrency(mod.price)}</td>
            </tr>
          ))}
          {discountAmount > 0 && (
            <tr className="text-red-600">
              <td className="border border-neutral-300 p-3" colSpan={2}>{t('다중 모듈 패키지 할인')}</td>
              <td className="border border-neutral-300 p-3 text-right">- {formatCurrency(discountAmount)}</td>
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr className="bg-neutral-50 font-bold">
            <td className="border border-neutral-300 p-3 text-center" colSpan={2}>{t('합 계')}</td>
            <td className="border border-neutral-300 p-3 text-right">{formatCurrency(finalPrice)}</td>
          </tr>
        </tfoot>
      </table>

      <div className="text-sm text-neutral-600 mt-12">
        <p className="font-bold mb-2">{t('[참고사항]')}</p>
        <ul className="list-disc pl-5 space-y-1">
          <li>{t('본 견적서의 유효기간은 발행일로부터 14일입니다.')}</li>
          <li>{t('모든 금액은 부가가치세(VAT) 별도 금액입니다.')}</li>
          <li>{t('서비스 이용 약관 및 환불 규정은 당사 홈페이지의 정책을 따릅니다.')}</li>
        </ul>
      </div>
    </div>
  );
}
