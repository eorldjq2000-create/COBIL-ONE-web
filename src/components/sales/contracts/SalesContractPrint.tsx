"use client";

import React, { forwardRef } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { contractPrintModel, type ContractPrintTarget } from '@/lib/sales/contracts/contractDisplay';

export interface SalesContractPrintProps {
  contract: ContractPrintTarget;
  createdDate?: string;
}

const SalesContractPrint = forwardRef<HTMLDivElement, SalesContractPrintProps>(function SalesContractPrint(
  { contract, createdDate },
  ref
) {
  const { t } = useLanguage();
  const model = contractPrintModel(contract);
  const displayCreatedDate = createdDate || model.valid_from;

  const buyerDetails = [model.buyer.biz_no, model.buyer.ceo, model.buyer.address]
    .filter(Boolean)
    .join(' · ');

  const sellerDetails = [model.seller.biz_no, model.seller.ceo_name, model.seller.address, model.seller.phone]
    .filter(Boolean)
    .join(' · ');

  return (
    <div
      ref={ref}
      className="fixed -left-[9999px] top-0 w-[794px] bg-white text-neutral-900 p-10 font-sans pointer-events-none text-xs"
      data-pdf-expand="true"
    >
      <div className="text-center pb-6 border-b border-neutral-300">
        <h1 className="text-2xl font-extrabold tracking-widest text-neutral-900 mb-2">
          {t('contract.screen.print_title')}
        </h1>
        <div className="flex justify-between items-center text-neutral-600 mt-4 text-[11px]">
          <div>
            <span className="font-bold">{t('contract.screen.print_contract_no')}: </span>
            <span className="font-mono">{model.contract_no}</span>
          </div>
          {model.quotation_no && (
            <div>
              <span className="font-bold">{t('contract.screen.print_quote_no')}: </span>
              <span className="font-mono">{model.quotation_no}</span>
            </div>
          )}
        </div>
      </div>

      <div className="my-5 space-y-2 text-[11px] leading-relaxed">
        <div className="flex">
          <span className="w-24 font-bold text-neutral-700 shrink-0">{t('contract.screen.print_buyer')}</span>
          <span className="text-neutral-900">
            <strong>{model.buyer.name}</strong>
            {buyerDetails ? ` · ${buyerDetails}` : ''}
          </span>
        </div>
        <div className="flex">
          <span className="w-24 font-bold text-neutral-700 shrink-0">{t('contract.screen.print_seller')}</span>
          <span className="text-neutral-900">
            <strong>{model.seller.company_name}</strong>
            {sellerDetails ? ` · ${sellerDetails}` : ''}
          </span>
        </div>
        <div className="flex">
          <span className="w-24 font-bold text-neutral-700 shrink-0">{t('contract.screen.print_period')}</span>
          <span className="font-mono font-semibold text-neutral-900">{model.period_text}</span>
        </div>
      </div>

      <table className="w-full border-collapse border border-neutral-300 my-4 text-[11px]">
        <thead>
          <tr className="bg-neutral-100 text-neutral-700 font-bold border-b border-neutral-300">
            <th className="border border-neutral-300 py-1.5 px-2 w-12 text-center">{t('contract.screen.table_no')}</th>
            <th className="border border-neutral-300 py-1.5 px-3 text-left">{t('contract.screen.table_item_spec')}</th>
            <th className="border border-neutral-300 py-1.5 px-2 w-28 text-left">{t('contract.screen.terms_delivery')}</th>
            <th className="border border-neutral-300 py-1.5 px-3 w-40 text-right">{t('contract.screen.table_unit_price')}</th>
          </tr>
        </thead>
        <tbody>
          {model.lines.map((line) => (
            <tr key={line.line_no} className="border-b border-neutral-200">
              <td className="border border-neutral-300 py-1.5 px-2 text-center text-neutral-600 font-mono">{line.line_no}</td>
              <td className="border border-neutral-300 py-1.5 px-3 font-semibold text-neutral-900">
                {line.item_name}
                {line.spec ? <span className="font-normal text-neutral-500 ml-1">({line.spec})</span> : ''}
              </td>
              <td className="border border-neutral-300 py-1.5 px-2 text-neutral-600">{line.spec || '-'}</td>
              <td className="border border-neutral-300 py-1.5 px-3 text-right font-mono font-bold text-neutral-900">
                {line.unit_price_formatted}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="my-4 space-y-1.5 text-[11px] text-neutral-700 bg-neutral-50 p-3 rounded border border-neutral-200">
        {model.payment_terms && (
          <div>
            <span className="font-bold">{t('contract.screen.terms_payment')}: </span>
            <span>{model.payment_terms}</span>
          </div>
        )}
        {model.delivery_terms && (
          <div>
            <span className="font-bold">{t('contract.screen.terms_delivery')}: </span>
            <span>{model.delivery_terms}</span>
          </div>
        )}
        {model.special_terms && (
          <div>
            <span className="font-bold">{t('contract.screen.terms_special')}: </span>
            <span>{model.special_terms}</span>
          </div>
        )}
        <div className="pt-2 text-neutral-800 font-medium">
          {t('contract.screen.print_fixed_notice')}
        </div>
        {model.terminated_notice && (
          <div className="pt-1 text-red-600 font-bold">
            {model.terminated_notice}
          </div>
        )}
      </div>

      <div className="mt-8 pt-4">
        <div className="text-right text-[11px] font-semibold text-neutral-700 mb-8">
          <span>{t('contract.screen.print_created_date')}: </span>
          <span className="font-mono">{displayCreatedDate}</span>
        </div>

        <div className="grid grid-cols-2 gap-8 text-[11px] mt-6">
          <div className="border border-neutral-300 p-4 rounded text-center">
            <div className="font-bold text-neutral-800 mb-6">{t('contract.screen.print_buyer')}</div>
            <div className="flex justify-between items-center text-neutral-700 px-4">
              <span>{model.buyer.name}</span>
              <span className="text-neutral-400">{t('contract.screen.print_sign_label')}</span>
            </div>
          </div>
          <div className="border border-neutral-300 p-4 rounded text-center">
            <div className="font-bold text-neutral-800 mb-6">{t('contract.screen.print_seller')}</div>
            <div className="flex justify-between items-center text-neutral-700 px-4">
              <span>{model.seller.company_name}</span>
              <span className="text-neutral-400">{t('contract.screen.print_sign_label')}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});

export default SalesContractPrint;
