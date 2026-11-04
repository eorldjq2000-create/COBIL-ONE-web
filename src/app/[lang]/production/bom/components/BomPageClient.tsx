'use client';

import React, { useState, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { ArrowLeft, GitPullRequest, History, FileText, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { BomMaterial, BomVersionDoc, DrawingDoc, EcoDoc } from '@/lib/production/ecos/types';
import EcoRequestModal from '@/components/production/ecos/EcoRequestModal';
import BomRevisionHistoryModal from '@/components/production/ecos/BomRevisionHistoryModal';
import DrawingPreviewModal from '@/components/production/ecos/DrawingPreviewModal';
import EcoDetailModal from '@/components/production/ecos/EcoDetailModal';
import BomMaterialsTable from '@/components/production/ecos/BomMaterialsTable';
import EcoListCard from '@/components/production/ecos/EcoListCard';

export interface BomItem {
  id: string;
  product_name: string;
  product_code?: string;
  unit: string;
  current_rev?: string;
  materials: BomMaterial[];
}

export default function BomPageClient({ initialBoms = [] }: { initialBoms?: BomItem[] }) {
  const { t } = useLanguage();
  const params = useParams();
  const lang = (params?.lang as string) || 'ko';

  const [boms] = useState<BomItem[]>(initialBoms);
  const [selectedBomId, setSelectedBomId] = useState<string>(initialBoms[0]?.id || '');
  const [versions, setVersions] = useState<BomVersionDoc[]>([]);
  const [ecos, setEcos] = useState<EcoDoc[]>([]);
  const [drawings, setDrawings] = useState<DrawingDoc[]>([]);
  const [loading, setLoading] = useState(false);

  const [isEcoModalOpen, setIsEcoModalOpen] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);
  const [selectedEco, setSelectedEco] = useState<EcoDoc | null>(null);

  const selectedBom = boms.find((b) => b.id === selectedBomId) || boms[0];

  const fetchVersionsAndEcos = async (bomId: string) => {
    if (!bomId) return;
    setLoading(true);
    try {
      const [verRes, ecoRes, dwgRes] = await Promise.all([
        fetch(`/api/production/ecos/versions?bomId=${bomId}`).then((r) => r.json()),
        fetch(`/api/production/ecos?bom_id=${bomId}`).then((r) => r.json()),
        fetch(`/api/production/ecos/drawings?itemId=${selectedBom?.product_code || bomId}`).then((r) => r.json())
      ]);
      if (verRes.success) setVersions(verRes.versions || []);
      if (ecoRes.success) setEcos(ecoRes.ecos || []);
      if (dwgRes.success) setDrawings(dwgRes.drawings || []);
    } catch {
      // fallback
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedBom?.id) fetchVersionsAndEcos(selectedBom.id);
  }, [selectedBom?.id]);

  const handleBackfill = async () => {
    try {
      const res = await fetch('/api/production/ecos/backfill', { method: 'POST' });
      const data = await res.json();
      if (data.success && selectedBom?.id) fetchVersionsAndEcos(selectedBom.id);
    } catch {
      // fallback
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#090A0F] text-neutral-900 dark:text-neutral-100 p-6 space-y-6 font-jakarta">
      <header className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href={`/${lang}/dashboard`} className="p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-xl font-bold">{t('자재명세서(BOM) & 설계변경(ECO)')}</h1>
            <p className="text-xs text-neutral-400">{t('BOM 버전 관리, 도면 파일 연동 및 설계변경 영향 분석 승인 체계')}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button onClick={handleBackfill} className="px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-xs font-semibold hover:bg-neutral-100 flex items-center gap-1.5">
            <RefreshCw className="w-3.5 h-3.5 text-neutral-500" />
            <span>{t('BOM 개정 백필')}</span>
          </button>
          {selectedBom && (
            <button onClick={() => setIsEcoModalOpen(true)} className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 flex items-center gap-1.5 shadow-sm">
              <GitPullRequest className="w-4 h-4" />
              <span>{t('ECO 요청')}</span>
            </button>
          )}
        </div>
      </header>

      {selectedBom ? (
        <div className="space-y-6">
          <div className="p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-100 dark:border-neutral-800 pb-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold">{selectedBom.product_name}</h2>
                  <span className="font-mono text-xs text-neutral-400">{selectedBom.product_code || selectedBom.id}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 font-mono font-bold text-xs">
                    {t('개정')}: {selectedBom.current_rev || 'A'}
                  </span>
                  <button onClick={() => setIsHistoryModalOpen(true)} className="px-2.5 py-0.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs hover:bg-neutral-100 flex items-center gap-1">
                    <History className="w-3 h-3 text-neutral-500" />
                    <span>{t('개정 이력')}</span>
                  </button>
                  {drawings.length > 0 && (
                    <button onClick={() => setIsPreviewModalOpen(true)} className="px-2.5 py-0.5 rounded-lg border border-purple-200 dark:border-purple-800 bg-purple-50/50 text-xs text-purple-700 dark:text-purple-300 flex items-center gap-1">
                      <FileText className="w-3 h-3 text-purple-500" />
                      <span>{t('도면')} ({drawings.length}{t('건')})</span>
                    </button>
                  )}
                </div>
              </div>

              {boms.length > 1 && (
                <select value={selectedBomId} onChange={(e) => setSelectedBomId(e.target.value)} className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-xs">
                  {boms.map((b) => <option key={b.id} value={b.id}>{b.product_name}</option>)}
                </select>
              )}
            </div>
            <BomMaterialsTable materials={selectedBom.materials || []} />
          </div>

          <EcoListCard ecos={ecos} loading={loading} onSelectEco={(eco) => setSelectedEco(eco)} />
        </div>
      ) : (
        <div className="p-12 text-center bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl text-neutral-400 text-xs">
          {t('등록된 BOM 정보가 없습니다.')}
        </div>
      )}

      {selectedBom && (
        <EcoRequestModal
          isOpen={isEcoModalOpen}
          onClose={() => setIsEcoModalOpen(false)}
          bom={selectedBom}
          onSuccess={() => fetchVersionsAndEcos(selectedBom.id)}
        />
      )}
      <BomRevisionHistoryModal
        isOpen={isHistoryModalOpen}
        onClose={() => setIsHistoryModalOpen(false)}
        productName={selectedBom?.product_name || ''}
        versions={versions}
      />
      <DrawingPreviewModal
        isOpen={isPreviewModalOpen}
        onClose={() => setIsPreviewModalOpen(false)}
        drawing={drawings[0] || null}
      />
      <EcoDetailModal
        isOpen={!!selectedEco}
        onClose={() => setSelectedEco(null)}
        eco={selectedEco}
        onRefresh={() => selectedBom?.id && fetchVersionsAndEcos(selectedBom.id)}
      />
    </div>
  );
}
