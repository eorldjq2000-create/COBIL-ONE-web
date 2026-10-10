'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Upload, Inbox, Calendar, AlertCircle } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { useEdiPartners } from '@/hooks/scm/useEdiPartners';
import { useEdiDocuments } from '@/hooks/scm/useEdiDocuments';
import { useEdiOutbound } from '@/hooks/scm/useEdiOutbound';
import { canConfirmEdi } from './ediAccess.logic';
import { queryForTab, filterByRange, type EdiDocumentItem } from './ediInbox.logic';
import { queryForOutboundTab } from './ediOutbound.logic';
import EdiInboxTable from './EdiInboxTable';
import EdiInboundDraft from './EdiInboundDraft';
import EdiUploadDialog from './EdiUploadDialog';
import EdiOutboundTable from './EdiOutboundTable';
import EdiFailedTable from './EdiFailedTable';
import EdiDocumentDetail from './EdiDocumentDetail';

export default function EdiInbox() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const canUpload = canConfirmEdi(appUser);
  const { partners } = useEdiPartners();

  const [activeTab, setActiveTab] = useState<'inbound' | 'outbound' | 'failed' | 'rejected'>('inbound');
  const [selectedPartnerId, setSelectedPartnerId] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [isUploadOpen, setIsUploadOpen] = useState(false);

  const inHook = useEdiDocuments(activeTab === 'inbound' || activeTab === 'rejected' ? selectedDocId : null);
  const outHook = useEdiOutbound(activeTab === 'outbound' || activeTab === 'failed' ? selectedDocId : null);

  useEffect(() => {
    outHook.loadFailedCount(selectedPartnerId);
    if (activeTab === 'inbound' || activeTab === 'rejected') {
      inHook.loadDocuments(queryForTab(activeTab, selectedPartnerId));
    } else {
      outHook.loadDocuments(queryForOutboundTab(activeTab, selectedPartnerId));
    }
  }, [activeTab, selectedPartnerId]);

  const rawDocs: any[] = useMemo(() => {
    if (activeTab === 'inbound') {
      return selectedPartnerId ? inHook.documents.filter((d) => d.status !== 'REJECTED') : inHook.documents;
    }
    if (activeTab === 'rejected') {
      return selectedPartnerId ? inHook.documents.filter((d) => d.status === 'REJECTED') : inHook.documents;
    }
    return outHook.documents;
  }, [activeTab, selectedPartnerId, inHook.documents, outHook.documents]);

  const filteredDocs = useMemo(() => {
    const rangeRes = filterByRange(rawDocs, dateFrom || undefined, dateTo || undefined);
    return rangeRes.docs || [];
  }, [rawDocs, dateFrom, dateTo]);

  const rangeCheck = useMemo(() => {
    if (dateFrom && dateTo) return filterByRange([], dateFrom, dateTo).error;
    return null;
  }, [dateFrom, dateTo]);

  const partnerMap = useMemo(() => new Map(partners.map((p) => [p.partner_id, p])), [partners]);

  if (selectedDocId) {
    if ((activeTab === 'inbound' || activeTab === 'rejected') && inHook.currentDoc) {
      return (
        <EdiInboundDraft
          doc={inHook.currentDoc}
          onBack={() => { setSelectedDocId(null); inHook.setCurrentDoc(null); inHook.loadDocuments(queryForTab(activeTab, selectedPartnerId)); }}
          onRelink={inHook.relink} onConfirm={inHook.confirm} onReject={inHook.reject} onReopen={inHook.reopen}
          onDownloadRaw={inHook.downloadRaw} isActionLoading={inHook.isActionLoading}
        />
      );
    }
    if ((activeTab === 'outbound' || activeTab === 'failed') && outHook.currentDoc) {
      return (
        <EdiDocumentDetail
          doc={outHook.currentDoc} partner={partnerMap.get(outHook.currentDoc.partner_id)}
          onBack={() => { setSelectedDocId(null); outHook.setCurrentDoc(null); outHook.loadDocuments(queryForOutboundTab(activeTab, selectedPartnerId)); }}
          onSend={outHook.send} onPortalExport={outHook.portalExport} onPortalDone={outHook.portalDone}
          onDownloadRaw={outHook.downloadRaw} onDeleteRaw={outHook.deleteRaw} isActionLoading={outHook.isActionLoading}
        />
      );
    }
  }

  const isLoading = activeTab === 'inbound' || activeTab === 'rejected' ? inHook.isLoading : outHook.isLoading;

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">{t('EDI 문서함')}</h1>
          <p className="text-xs text-zinc-500 mt-1">{t('거래처 EDI 발주 수신 및 수주 초안 확정')}</p>
        </div>
        {canUpload && (
          <button
            type="button" onClick={() => setIsUploadOpen(true)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow flex items-center gap-2 transition"
          >
            <Upload className="w-4 h-4" />{t('발주 파일 올리기')}
          </button>
        )}
      </div>

      <div className="p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex rounded-xl bg-zinc-100 dark:bg-zinc-800 p-1 flex-wrap">
          {(['inbound', 'outbound', 'failed', 'rejected'] as const).map((tab) => (
            <button
              key={tab} type="button" onClick={() => { setActiveTab(tab); setSelectedDocId(null); }}
              className={`min-h-[44px] px-4 py-2 rounded-lg text-sm font-semibold transition flex items-center gap-1.5 ${
                activeTab === tab ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-sm' : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              {tab === 'inbound' && t('받은 발주')}
              {tab === 'outbound' && t('보낸 ASN')}
              {tab === 'failed' && (
                <>
                  <span>{t('실패')}</span>
                  {outHook.failedBadge && (
                    <span className="px-1.5 py-0.2 rounded-full text-xs font-bold bg-rose-500 text-white">
                      {outHook.failedBadge}
                    </span>
                  )}
                </>
              )}
              {tab === 'rejected' && t('반려됨')}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedPartnerId} onChange={(e) => setSelectedPartnerId(e.target.value)}
            className="min-h-[44px] px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100"
          >
            <option value="">{t('전체 거래처')}</option>
            {partners.map((p) => (
              <option key={p.partner_id} value={p.partner_id}>{p.client_name || p.sender_id}</option>
            ))}
          </select>
          <div className="flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-zinc-400" />
            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} aria-label={t('시작일')}
              className="min-h-[44px] px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs text-zinc-800 dark:text-zinc-200" />
            <span className="text-zinc-400 text-xs">~</span>
            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} aria-label={t('종료일')}
              className="min-h-[44px] px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs text-zinc-800 dark:text-zinc-200" />
          </div>
        </div>
      </div>

      {rangeCheck === 'RANGE_TOO_LONG' && (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{t('최대 366일까지 조회할 수 있습니다')}</span>
        </div>
      )}

      {isLoading ? (
        <div className="p-12 text-center text-zinc-400 text-sm">{t('문서 목록을 불러오는 중…')}</div>
      ) : activeTab === 'outbound' ? (
        <EdiOutboundTable documents={filteredDocs} partners={partners} onSelectDoc={(id) => { setSelectedDocId(id); outHook.loadDocument(id); }} />
      ) : activeTab === 'failed' ? (
        <EdiFailedTable documents={filteredDocs} partners={partners} onSelectDoc={(id) => { setSelectedDocId(id); outHook.loadDocument(id); }} onSend={outHook.send} isActionLoading={outHook.isActionLoading} />
      ) : filteredDocs.length === 0 ? (
        <div className="p-16 text-center rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm flex flex-col items-center justify-center">
          <div className="w-12 h-12 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-400 mb-3"><Inbox className="w-6 h-6" /></div>
          <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-300 mb-4">{t('새 발주가 없습니다')}</p>
          {canUpload && (
            <button type="button" onClick={() => setIsUploadOpen(true)} className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow transition">
              {t('발주 파일 올리기')}
            </button>
          )}
        </div>
      ) : (
        <EdiInboxTable documents={filteredDocs} onSelectDoc={(id) => { setSelectedDocId(id); inHook.loadDocument(id); }} partners={partners} />
      )}

      {isUploadOpen && (
        <EdiUploadDialog
          isOpen={isUploadOpen} onClose={() => setIsUploadOpen(false)} partners={partners} onUpload={inHook.upload}
          onSuccess={() => inHook.loadDocuments(queryForTab(activeTab === 'inbound' || activeTab === 'rejected' ? activeTab : 'inbound', selectedPartnerId))}
        />
      )}
    </div>
  );
}
