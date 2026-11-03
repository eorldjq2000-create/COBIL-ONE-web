"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { FileText, Plus, Search, X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import ConvertToContractModal from "@/components/sales/contracts/ConvertToContractModal";
import type { Quotation } from "@/types/orders/quotations";
import { useQuotations } from "./components/useQuotations";
import { useQuotationForm } from "./components/useQuotationForm";
import QuotationForm from "./components/QuotationForm";
import QuotationList from "./components/QuotationList";
import QuotationPrintModal from "./components/QuotationPrintModal";

export default function QuotationsPage() {
  const params = useParams();
  const lang = (params?.lang as string) || "ko";
  const { t } = useLanguage();
  const { quotations, clients, masterItems, loading, fetchQuotations, convertToOrder } = useQuotations();

  const [isCreating, setIsCreating] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [printing, setPrinting] = useState<Quotation | null>(null);
  const [convertingQuotation, setConvertingQuotation] = useState<Quotation | null>(null);

  const form = useQuotationForm(clients, masterItems, () => { setIsCreating(false); fetchQuotations(); });

  const term = searchTerm.toLowerCase();
  const filtered = quotations.filter(q =>
    q.quotation_no?.toLowerCase().includes(term) || q.client_name?.toLowerCase().includes(term)
  );

  return (
    <main className="w-full max-w-[96%] mx-auto p-4 md:p-8 flex flex-col min-h-screen">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold flex items-center gap-3">
            <FileText className="w-8 h-8 text-blue-600" />
            {t("견적서 관리 (Quotation Pipeline)")}
          </h1>
          <p className="text-neutral-500 dark:text-neutral-400 text-sm mt-1">
            {t("고객 견적 작성, 리비전 이력 추적 및 1클릭 수주 전환 원스톱 파이프라인")}
          </p>
        </div>
        <button
          onClick={() => setIsCreating(!isCreating)}
          className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-6 py-3.5 rounded-2xl flex items-center gap-2 transition-all shadow-lg shadow-blue-500/20"
        >
          {isCreating ? <X className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
          {isCreating ? t("작성 취소") : t("새 견적서 작성")}
        </button>
      </div>

      {isCreating && (
        <QuotationForm form={form} clients={clients} masterItems={masterItems} onCancel={() => setIsCreating(false)} />
      )}

      <div className="flex gap-4 mb-6 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-5 shadow-sm">
        <div className="flex-1 relative">
          <Search className="w-5 h-5 text-neutral-400 absolute left-4 top-3.5" />
          <input
            type="text"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder={t("견적 번호 또는 거래처명으로 검색...")}
            className="w-full pl-12 pr-4 py-3 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm focus:border-blue-500 outline-none"
          />
        </div>
      </div>

      <QuotationList
        lang={lang}
        loading={loading}
        quotations={filtered}
        onPrint={setPrinting}
        onConvertToOrder={convertToOrder}
        onConvertToContract={setConvertingQuotation}
      />

      {convertingQuotation && (
        <ConvertToContractModal
          quotation={convertingQuotation}
          onClose={() => setConvertingQuotation(null)}
          onSuccess={() => { setConvertingQuotation(null); fetchQuotations(); }}
        />
      )}

      {printing && <QuotationPrintModal quotation={printing} onClose={() => setPrinting(null)} />}
    </main>
  );
}
