"use client";

import React, { useState } from 'react';
import OrderForm from './sub/OrderForm';
import OrderList from './sub/OrderList';
import { Plus, FileSpreadsheet } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from '@/components/common/ModalPortal';
import SalesOrderImportPanel from '../SalesOrderImportPanel';

interface SalesOrdersFrameProps {
  salesOrders: any[];
  clients: any[];
  canWrite: boolean;
  search: string;
  setSearch: React.Dispatch<React.SetStateAction<string>>;
  isSubmitting: boolean;
  form: any;
  setForm: any;
  handleCreateSalesOrder: (e: React.FormEvent) => Promise<void>;
}

export default function SalesOrdersFrame({
  salesOrders,
  clients,
  canWrite,
  search,
  setSearch,
  isSubmitting,
  form,
  setForm,
  handleCreateSalesOrder
}: SalesOrdersFrameProps) {
    const { t } = useLanguage();
  const [showMobileForm, setShowMobileForm] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);

  return (
    <div className="w-full h-full bg-gray-50 dark:bg-[#0a0a0a] overflow-y-auto no-scrollbar">
      <div className="flex flex-col min-h-full p-4 md:p-6 gap-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 shrink-0">
          <div className="flex items-center gap-3">
            <div>
              <h2 className="text-xl font-extrabold text-neutral-900 dark:text-white">{t('주문 및 수주 관리')}</h2>
              <p className="text-xs text-neutral-500 mt-1">{t('매출 및 매입 거래 내역을 등록하고 관리합니다.')}</p>
            </div>
            {canWrite && (
              <button
                type="button"
                onClick={() => setShowImportModal(true)}
                className="ml-2 px-3 py-1.5 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition border border-neutral-200 dark:border-neutral-700 shadow-sm"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                {t('엑셀로 가져오기')}
              </button>
            )}
          </div>
          
          {/* Mobile action button to show form as a modal */}
          <div className="md:hidden w-full flex gap-2">
            {canWrite && (
              <button 
                onClick={() => setShowMobileForm(true)}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition shadow-sm"
              >
                <Plus className="w-4 h-4" />
                {t('신규 등록')}</button>
            )}
          </div>
        </div>

        <div className="flex-1 flex flex-col md:flex-row gap-6 min-h-0 relative">
          {/* Left side: Order List */}
          <div className="flex-1 w-full min-w-0 h-full">
            <OrderList 
              salesOrders={salesOrders}
              search={search}
              setSearch={setSearch}
            />
          </div>

          {/* Right side: Desktop Form */}
          <div className="hidden md:block w-80 lg:w-96 shrink-0 h-full">
            {canWrite ? (
              <OrderForm 
                form={form}
                setForm={setForm}
                clients={clients}
                isSubmitting={isSubmitting}
                handleCreateSalesOrder={handleCreateSalesOrder}
              />
            ) : (
               <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm w-full h-full flex items-center justify-center text-neutral-400 text-xs text-center">
                 {t('등록 권한이 없습니다.')}<br/>{t('관리자에게 문의하세요.')}</div>
            )}
          </div>
        </div>

        {/* Mobile Form Modal */}
        {showMobileForm && (
          <ModalPortal>
          <div className="md:hidden fixed inset-0 z-50 flex flex-col bg-white dark:bg-neutral-900 animate-in slide-in-from-bottom-full">
            <div className="flex-1 overflow-y-auto w-full p-4">
              <div className="flex justify-end mb-2">
                 <button onClick={() => setShowMobileForm(false)} className="px-4 py-2 bg-neutral-100 dark:bg-neutral-800 rounded-lg text-xs font-bold">{t('닫기')}</button>
              </div>
              <OrderForm 
                form={form}
                setForm={setForm}
                clients={clients}
                isSubmitting={isSubmitting}
                handleCreateSalesOrder={async (e) => {
                  await handleCreateSalesOrder(e);
                  setShowMobileForm(false);
                }}
                onClose={() => setShowMobileForm(false)}
              />
            </div>
          </div>
          </ModalPortal>
        )}

        {showImportModal && (
          <SalesOrderImportPanel
            onClose={() => setShowImportModal(false)}
            onImported={() => {
              setShowImportModal(false);
            }}
          />
        )}
      </div>

      {/* Spacer for bottom scroll padding (Epic rule) */}
      <div className="h-[200px] shrink-0 w-full" />
    </div>
  );
}
