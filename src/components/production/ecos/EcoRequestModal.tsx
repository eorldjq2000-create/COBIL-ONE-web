'use client';

import React, { useState, useRef } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { BomMaterial, EcoImpactSummary } from '@/lib/production/ecos/types';
import { v2Fetch } from '@/lib/v2/client';
import EcoImpactTable from './EcoImpactTable';
import EcoMaterialEditor from './EcoMaterialEditor';
import { X, GitPullRequest, ArrowRight, Sparkles } from 'lucide-react';
import { getNextRevision } from '@/lib/production/ecos/bomRevisionHelper';

interface EcoRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  bom: {
    id: string;
    product_name: string;
    product_code?: string;
    current_rev?: string;
    materials: BomMaterial[];
  };
  onSuccess: () => void;
}

export default function EcoRequestModal({ isOpen, onClose, bom, onSuccess }: EcoRequestModalProps) {
  const { t } = useLanguage();
  const { appUser, currentViewBranchId } = useAuth();
  const reqContext = { companyId: appUser?.company_code || undefined, branchId: currentViewBranchId };
  const currentRev = bom.current_rev || 'A';
  const [title, setTitle] = useState('');
  const [reason, setReason] = useState('');
  const [toRev, setToRev] = useState(getNextRevision(currentRev));
  const [effectiveDate, setEffectiveDate] = useState('2026-11-20');
  const [materials, setMaterials] = useState<BomMaterial[]>(
    bom.materials && bom.materials.length > 0 ? JSON.parse(JSON.stringify(bom.materials)) : [{ name: '', qty: 1, unit: 'EA' }]
  );
  const [impact, setImpact] = useState<EcoImpactSummary | null>(null);
  const [isLoadingImpact, setIsLoadingImpact] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const impactIdemRef = useRef<{ sig: string; key: string } | null>(null);
  const createIdemRef = useRef<{ sig: string; key: string; draftId?: string; impactId?: string } | null>(null);

  if (!isOpen) return null;

  const handleMaterialChange = (idx: number, field: keyof BomMaterial, val: string | number) => {
    const updated = [...materials];
    updated[idx] = { ...updated[idx], [field]: val };
    setMaterials(updated);
  };

  const handleCalculateImpact = async () => {
    setIsLoadingImpact(true);
    setErrorMsg('');
    try {
      const itemIds = materials.map((m) => m.sku_code || m.name).filter(Boolean);
      const method = 'POST', path = '/api/v2/production/eco';
      const body = JSON.stringify({ action: 'impact_preview', bom_id: bom.id, item_ids: itemIds });
      const sig = JSON.stringify([method, path, body]);
      if (!impactIdemRef.current || impactIdemRef.current.sig !== sig) {
        impactIdemRef.current = { sig, key: crypto.randomUUID() };
      }
      const data = await v2Fetch<any>(path, { method, body, headers: { 'Idempotency-Key': impactIdemRef.current.key }, ...reqContext });
      impactIdemRef.current = null;
      if (data?.impact) setImpact(data.impact);
      else setErrorMsg(t('영향 분석 계산 실패'));
    } catch {
      setErrorMsg(t('영향 분석 중 네트워크 오류가 발생했습니다.'));
    } finally {
      setIsLoadingImpact(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !reason.trim() || !effectiveDate) {
      setErrorMsg(t('필수 항목을 모두 입력해주세요.'));
      return;
    }
    setIsSubmitting(true);
    setErrorMsg('');
    try {
      const draftId = createIdemRef.current?.draftId || crypto.randomUUID();
      const impactId = createIdemRef.current?.impactId || crypto.randomUUID();
      const method = 'POST', path = '/api/v2/production/eco';
      const body = JSON.stringify({
        action: 'create', id: draftId, title: title.trim(), bom_id: bom.id, reason: reason.trim(),
        from_rev: currentRev, to_rev: toRev.trim().toUpperCase(), effective_date: effectiveDate,
        effective_on: effectiveDate, new_materials: materials, impact,
        impacts: [{ id: impactId, resource_type: 'bom', resource_id: bom.id, impact: { description: reason.trim() } }],
        drawings: [],
      });
      const sig = JSON.stringify([method, path, body]);
      if (!createIdemRef.current || createIdemRef.current.sig !== sig) {
        createIdemRef.current = { sig, key: crypto.randomUUID(), draftId, impactId };
      }
      await v2Fetch(path, { method, body, headers: { 'Idempotency-Key': createIdemRef.current.key }, ...reqContext });
      createIdemRef.current = null;
      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || t('ECO 요청 등록에 실패했습니다.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 font-jakarta">
        <div className="relative w-full max-w-3xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-2xl flex flex-col max-h-[90vh]">
          <div className="flex items-center justify-between p-4 border-b border-neutral-200 dark:border-neutral-800">
            <div className="flex items-center gap-2">
              <GitPullRequest className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <div>
                <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">{t('설계변경(ECO) 요청')}</h2>
                <div className="flex items-center gap-2 text-xs text-neutral-500">
                  <span>{bom.product_name}</span>
                  <span className="font-mono px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800">{t('현재 개정')}: {currentRev}</span>
                </div>
              </div>
            </div>
            <button onClick={onClose} className="p-1.5 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 rounded-lg" aria-label={t('닫기')}>
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-5 flex-1 overflow-y-auto space-y-4 text-xs">
            {errorMsg && <div className="p-3 rounded-lg bg-red-500/10 border border-red-200 text-red-600">{errorMsg}</div>}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold mb-1">{t('변경 제목')}</label>
                <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('예: 브래킷 두께 2T에서 2.3T로 변경')} className="w-full px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950" required />
              </div>

              <div className="flex items-center gap-3">
                <div className="flex-1">
                  <label className="block font-semibold mb-1">{t('목표 개정')}</label>
                  <div className="flex items-center gap-2">
                    <span className="font-mono px-2.5 py-2 rounded border bg-neutral-100 dark:bg-neutral-800">{currentRev}</span>
                    <ArrowRight className="w-4 h-4 text-neutral-400" />
                    <input type="text" value={toRev} onChange={(e) => setToRev(e.target.value.toUpperCase())} className="w-16 px-2.5 py-2 font-mono font-bold rounded-lg border border-blue-500 bg-white dark:bg-neutral-950 text-center" required />
                  </div>
                </div>
                <div className="flex-1">
                  <label className="block font-semibold mb-1">{t('적용일(KST)')}</label>
                  <input type="date" value={effectiveDate} onChange={(e) => setEffectiveDate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 font-mono" required />
                </div>
              </div>
            </div>

            <div>
              <label className="block font-semibold mb-1">{t('변경 사유')}</label>
              <textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('설계 변경의 구체적인 이유 및 고객사 요구사항을 입력하세요')} rows={2} className="w-full px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950" required />
            </div>

            <EcoMaterialEditor
              materials={materials}
              onChange={handleMaterialChange}
              onAdd={() => setMaterials([...materials, { name: '', qty: 1, unit: 'EA' }])}
              onRemove={(idx) => setMaterials(materials.filter((_, i) => i !== idx))}
            />

            <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold">{t('영향 분석')}</span>
                <button type="button" onClick={handleCalculateImpact} disabled={isLoadingImpact} className="px-3 py-1 rounded bg-purple-500/10 text-purple-600 dark:text-purple-400 hover:bg-purple-500/20 font-semibold flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isLoadingImpact ? t('계산 중...') : t('영향 사전 분석')}</span>
                </button>
              </div>
              {impact && <EcoImpactTable impact={impact} />}
            </div>

            <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 flex justify-end gap-2">
              <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 font-semibold">{t('취소')}</button>
              <button type="submit" disabled={isSubmitting} className="px-5 py-2 rounded-xl bg-blue-600 text-white font-semibold hover:bg-blue-700 shadow-sm disabled:opacity-50">
                {isSubmitting ? t('등록 중...') : t('ECO 요청 등록')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
