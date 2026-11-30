'use client';

import { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import ConvertToContractModal from '@/components/sales/contracts/ConvertToContractModal';
import type { QuotationRow } from '../estimates/components/v2QuotationModel';
import { useQuotations } from './components/useQuotations';
import { useQuotationForm } from './components/useQuotationForm';
import QuotationForm from './components/QuotationForm';
import QuotationList from './components/QuotationList';
import QuotationPrintModal from './components/QuotationPrintModal';

export default function QuotationsPage() {
  const { t } = useLanguage();
  const data = useQuotations();
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [printing, setPrinting] = useState<QuotationRow | null>(null);
  const [converting, setConverting] = useState<QuotationRow | null>(null);
  const form = useQuotationForm(data.clients, data.masterItems, () => {
    setCreating(false);
    void data.fetchQuotations();
  });
  const term = search.trim().toLowerCase();
  const filtered = data.quotations.filter(row =>
    row.document_no?.toLowerCase().includes(term) ||
    data.clients.find(party => party.id === row.party_id)?.legal_name.toLowerCase().includes(term));
  return (
    <main className="max-w-7xl mx-auto p-6 space-y-6">
      <h1 className="text-2xl font-bold">{t('견적서 관리')}</h1>
      <p>{t('최근 200건 기준 · 금액은 서버에서 계산됩니다.')}</p>
      <button onClick={() => setCreating(true)}>{t('새 견적서 작성')}</button>
      {creating && <QuotationForm form={form} clients={data.clients} masterItems={data.masterItems} onCancel={() => setCreating(false)} />}
      <label className="block">{t('견적 검색')}
        <input value={search} onChange={e => setSearch(e.target.value)} className="border rounded-xl p-2 dark:bg-neutral-900" />
      </label>
      {data.error ? <p role="alert">{t('견적서 목록을 불러오지 못했습니다.')}</p> :
        <QuotationList loading={data.loading} quotations={filtered} parties={data.clients} onPrint={setPrinting} onConvertToContract={setConverting} onRefresh={() => { void data.fetchQuotations(); }} />}
      {converting && <ConvertToContractModal quotation={converting} onClose={() => setConverting(null)} onSuccess={() => { setConverting(null); void data.fetchQuotations(); }} />}
      {printing && <QuotationPrintModal quotation={printing} onClose={() => setPrinting(null)} />}
    </main>
  );
}
