'use client';

import React, { useState, useRef } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { EcoDoc } from '@/lib/production/ecos/types';
import { v2Fetch } from '@/lib/v2/client';
import EcoImpactTable from './EcoImpactTable';
import EcoStatusBadge from './EcoStatusBadge';
import { X, CheckCircle, XCircle, Send, Play, Layers } from 'lucide-react';

interface EcoDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  eco: EcoDoc | null;
  onRefresh: () => void;
}

export default function EcoDetailModal({ isOpen, onClose, eco, onRefresh }: EcoDetailModalProps) {
  const { t } = useLanguage();
  const { appUser, currentViewBranchId } = useAuth();
  const reqContext = { companyId: appUser?.company_code || undefined, branchId: currentViewBranchId };
  const [isProcessing, setIsProcessing] = useState(false);
  const [msg, setMsg] = useState('');
  const approveIdemRef = useRef<{ sig: string; key: string; approvalId?: string } | null>(null);
  const applyIdemRef = useRef<{ sig: string; key: string } | null>(null);

  if (!isOpen || !eco) return null;

  const handleApproveAction = async (action: 'SUBMIT' | 'APPROVE' | 'REJECT') => {
    setIsProcessing(true);
    setMsg('');
    try {
      const v2Action = action === 'SUBMIT' ? 'review' : action === 'APPROVE' ? 'approve' : 'reject';
      const approvalId = action === 'APPROVE'
        ? (approveIdemRef.current?.approvalId || crypto.randomUUID())
        : undefined;
      const method = 'POST', path = '/api/v2/production/eco';
      const body = JSON.stringify({ action: v2Action, id: eco.id, row_version: '1', approval_id: approvalId });
      const sig = JSON.stringify([method, path, body]);
      if (!approveIdemRef.current || approveIdemRef.current.sig !== sig) {
        approveIdemRef.current = { sig, key: crypto.randomUUID(), approvalId };
      }
      await v2Fetch(path, { method, body, headers: { 'Idempotency-Key': approveIdemRef.current.key }, ...reqContext });
      approveIdemRef.current = null;
      onRefresh();
      onClose();
    } catch (err: any) {
      setMsg(err?.message || t('결재 처리에 실패했습니다.'));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleApplyNow = async () => {
    setIsProcessing(true);
    setMsg('');
    try {
      const method = 'POST', path = '/api/v2/production/eco';
      const body = JSON.stringify({ action: 'apply', id: eco.id, row_version: '1' });
      const sig = JSON.stringify([method, path, body]);
      if (!applyIdemRef.current || applyIdemRef.current.sig !== sig) {
        applyIdemRef.current = { sig, key: crypto.randomUUID() };
      }
      await v2Fetch(path, { method, body, headers: { 'Idempotency-Key': applyIdemRef.current.key }, ...reqContext });
      applyIdemRef.current = null;
      onRefresh();
      onClose();
    } catch (err: any) {
      setMsg(err?.message || t('적용 처리에 실패했습니다.'));
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 font-jakarta">
        <div className="relative w-full max-w-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-2xl flex flex-col max-h-[85vh]">
          <div className="flex items-center justify-between p-4 border-b border-neutral-200 dark:border-neutral-800">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs text-neutral-400">{eco.no}</span>
                <EcoStatusBadge status={eco.status} />
              </div>
              <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100 mt-0.5">{eco.title}</h2>
            </div>
            <button onClick={onClose} className="p-1.5 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 rounded-lg" aria-label={t('닫기')}>
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-4 flex-1 overflow-y-auto space-y-4 text-xs">
            {msg && <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-200 text-red-600">{msg}</div>}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 rounded-xl bg-neutral-50 dark:bg-neutral-950/50 border border-neutral-200 dark:border-neutral-800 font-mono">
              <div>
                <span className="text-neutral-400 block font-sans">{t('이전 개정')}</span>
                <span className="font-bold text-neutral-700 dark:text-neutral-200">{eco.from_rev}</span>
              </div>
              <div>
                <span className="text-neutral-400 block font-sans">{t('목표 개정')}</span>
                <span className="font-bold text-blue-600 dark:text-blue-400">{eco.to_rev}</span>
              </div>
              <div>
                <span className="text-neutral-400 block font-sans">{t('적용일(KST)')}</span>
                <span className="text-neutral-700 dark:text-neutral-200">{eco.effective_date}</span>
              </div>
              <div>
                <span className="text-neutral-400 block font-sans">{t('결재 문서')}</span>
                <span className="text-neutral-700 dark:text-neutral-200">{eco.approval_doc_id || t('미상신')}</span>
              </div>
            </div>

            <div className="space-y-1">
              <span className="font-semibold text-neutral-700 dark:text-neutral-300">{t('변경 사유')}</span>
              <p className="p-2.5 rounded-lg bg-neutral-50 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">{eco.reason}</p>
            </div>

            {eco.impact && (
              <div className="space-y-2">
                <span className="font-semibold text-neutral-700 dark:text-neutral-300">{t('영향 분석 결과')}</span>
                <EcoImpactTable impact={eco.impact} />
              </div>
            )}

            <div className="space-y-2">
              <div className="font-semibold text-neutral-700 dark:text-neutral-300 flex items-center gap-1">
                <Layers className="w-3.5 h-3.5" />
                <span>{t('새 버전 자재 명세')} ({eco.new_materials?.length || 0}{t('개')})</span>
              </div>
              <div className="space-y-1 max-h-32 overflow-y-auto">
                {(eco.new_materials || []).map((m, idx) => (
                  <div key={idx} className="flex items-center justify-between p-1.5 rounded bg-neutral-50 dark:bg-neutral-800 text-[11px]">
                    <span>{m.name} {m.sku_code ? `(${m.sku_code})` : ''}</span>
                    <span className="font-mono font-bold">{m.qty} {m.unit}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="p-3 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
            <button onClick={onClose} className="px-3 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-xs font-semibold">
              {t('닫기')}
            </button>

            <div className="flex items-center gap-2">
              {eco.status === 'DRAFT' && (
                <button onClick={() => handleApproveAction('SUBMIT')} disabled={isProcessing} className="px-4 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 flex items-center gap-1.5 shadow-sm">
                  <Send className="w-3.5 h-3.5" />
                  <span>{t('결재 상신')}</span>
                </button>
              )}
              {eco.status === 'REVIEW' && (
                <>
                  <button onClick={() => handleApproveAction('REJECT')} disabled={isProcessing} className="px-3 py-1.5 rounded-lg border border-red-200 text-red-600 text-xs font-semibold hover:bg-red-50 flex items-center gap-1">
                    <XCircle className="w-3.5 h-3.5" />
                    <span>{t('반려')}</span>
                  </button>
                  <button onClick={() => handleApproveAction('APPROVE')} disabled={isProcessing} className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 flex items-center gap-1 shadow-sm">
                    <CheckCircle className="w-3.5 h-3.5" />
                    <span>{t('승인')}</span>
                  </button>
                </>
              )}
              {eco.status === 'APPROVED' && (
                <button onClick={handleApplyNow} disabled={isProcessing} className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 flex items-center gap-1 shadow-sm">
                  <Play className="w-3.5 h-3.5" />
                  <span>{t('적용일에 반영하기')}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
