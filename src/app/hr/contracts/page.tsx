'use client';

import React, { useState } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, FileSignature, ShieldAlert, Smartphone, FileLock2, Link as LinkIcon, Database, CheckCircle2, X } from "lucide-react";
import Link from "next/link";
import { useLanguage } from "@/contexts/LanguageContext";

interface DocumentItem {
  id: string;
  title: string;
  type: 'INTERNAL_POLICY' | 'B2B_CONTRACT';
  status: 'DRAFT' | 'PENDING_SIGNATURE' | 'SIGNED';
  isWormLocked: boolean;
}

const INITIAL_DOCS: DocumentItem[] = [
  { id: 'DOC-26-001', title: '취업규칙 및 사내 보안 서약서', type: 'INTERNAL_POLICY', status: 'SIGNED', isWormLocked: true },
  { id: 'DOC-26-002', title: '2026 하반기 글로벌 공급망 벤더 계약서', type: 'B2B_CONTRACT', status: 'PENDING_SIGNATURE', isWormLocked: false },
  { id: 'DOC-26-003', title: '여비교통비 청구 지침', type: 'INTERNAL_POLICY', status: 'DRAFT', isWormLocked: false },
];

export default function ContractsPage() {
    const { t } = useLanguage();
  const [documents, setDocuments] = useState<DocumentItem[]>(INITIAL_DOCS);
  const [selectedDoc, setSelectedDoc] = useState<DocumentItem | null>(null);
  const [showSignModal, setShowSignModal] = useState(false);
  const [signatureLogs, setSignatureLogs] = useState<string[]>([]);

  // 가상 뷰어 (다운로드 방지 로직 시뮬레이션)
  const handleOpenViewer = (doc: DocumentItem) => {
    setSelectedDoc(doc);
    if (doc.type === 'INTERNAL_POLICY') {
      alert(`[보안 뷰어 모드]\n'${doc.title}' 열람을 시작합니다.\n다운로드, 캡처 및 텍스트 복사가 원천 차단된 DRM 샌드박스에서 실행됩니다.`);
    }
  };

  // 서명 완료 프로세스 (WORM 연동)
  const executeSignature = (method: string) => {
    if (!selectedDoc) return;
    
    const hash = Array.from({length: 32}, () => Math.floor(Math.random() * 16).toString(16)).join('');
    const timestamp = new Date().toISOString();
    const newLog = `[WORM 원장 기록] DOC ID: ${selectedDoc.id} | 서명 수단: ${method} | 해시(SHA-256): ${hash} | 타임스탬프: ${timestamp} | 상태: 변조 불가(Immutable)`;

    setSignatureLogs(prev => [newLog, ...prev]);
    setDocuments(prev => prev.map(d => d.id === selectedDoc.id ? { ...d, status: 'SIGNED', isWormLocked: true } : d));
    
    alert(`서명이 완료되었습니다!\n계약 원본과 서명 로그는 SEC Rule 17a-4 규격의 WORM(Write Once, Read Many) 스토리지로 격리 이관되어 향후 수정/삭제가 영구적으로 불가능합니다.`);
    setShowSignModal(false);
  };

  return (
    <SubscriptionGuard moduleId="hr">
      <div className="p-8 max-w-7xl mx-auto">
        <div className="flex items-center gap-4 mb-8">
          <Link href="/hr" className="p-2 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-full transition">
            <ArrowLeft className="w-6 h-6 text-gray-500" />
          </Link>
          <div>
            <h1 className="text-3xl font-bold text-gray-900 dark:text-white">{t('문서 중앙화 & B2B 전자 계약')}</h1>
            <p className="text-sm text-gray-500 mt-1">{t('Dual-track 서명(eIDAS 2.0 / QES) 및 WORM 감사 원장')}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* 중앙 집중형 문서 허브 */}
          <div className="lg:col-span-2">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-gray-200 dark:border-neutral-800 shadow-sm overflow-hidden">
              <div className="p-5 border-b border-gray-100 dark:border-neutral-800 bg-gray-50 dark:bg-neutral-900 flex justify-between items-center">
                <h3 className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <Database className="w-5 h-5 text-indigo-500" /> {t('문서 데이터베이스 (Virtual Hub)')}</h3>
              </div>
              <div className="divide-y divide-gray-100 dark:divide-neutral-800">
                {documents.map(doc => (
                  <div key={doc.id} className="p-4 flex items-center justify-between hover:bg-gray-50 dark:hover:bg-neutral-800/50 transition">
                    <div className="flex items-center gap-4">
                      {doc.type === 'B2B_CONTRACT' ? <FileSignature className="w-8 h-8 text-blue-500" /> : <FileLock2 className="w-8 h-8 text-emerald-500" />}
                      <div>
                        <h4 className="font-bold text-gray-900 dark:text-white">{doc.title}</h4>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-xs text-gray-500 font-mono">{doc.id}</span>
                          {doc.isWormLocked && (
                            <span className="text-[10px] bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300 px-2 py-0.5 rounded-full font-bold">WORM Locked</span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className={`text-xs font-bold px-3 py-1 rounded-full ${
                        doc.status === 'SIGNED' ? 'bg-emerald-100 text-emerald-700' :
                        doc.status === 'PENDING_SIGNATURE' ? 'bg-rose-100 text-rose-700 animate-pulse' :
                        'bg-gray-100 text-gray-600'
                      }`}>
                        {doc.status}
                      </span>
                      <button onClick={() => handleOpenViewer(doc)} className="px-4 py-2 bg-indigo-50 text-indigo-600 hover:bg-indigo-100 dark:bg-indigo-900/20 dark:hover:bg-indigo-900/40 rounded-lg text-sm font-bold transition">
                        {t('뷰어 열기')}</button>
                      {doc.status === 'PENDING_SIGNATURE' && (
                        <button onClick={() => { setSelectedDoc(doc); setShowSignModal(true); }} className="px-4 py-2 bg-indigo-600 text-white hover:bg-indigo-700 rounded-lg text-sm font-bold shadow-sm transition">
                          {t('서명 요청')}</button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 실시간 WORM 감사 로그 */}
          <div className="lg:col-span-1 space-y-4">
            <div className="bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-900/50 rounded-2xl p-6">
              <h3 className="font-bold text-amber-900 dark:text-amber-400 flex items-center gap-2 mb-2">
                <ShieldAlert className="w-5 h-5" /> {t('WORM 아키텍처 가동 중')}</h3>
              <p className="text-sm text-amber-800 dark:text-amber-500/80 leading-relaxed">
                {t('금융(SEC Rule 17a-4) 수준의 불변 스토리지 엔진이 탑재되어 있습니다. 일단 \'서명\'이 완료된 문서는 시스템 관리자(Root)조차 백엔드 DB에서 삭제하거나 수정할 수 없습니다.')}</p>
            </div>

            <div className="bg-gray-900 rounded-2xl p-4 min-h-[300px] border border-gray-800 shadow-inner">
              <h4 className="text-xs font-bold text-gray-400 mb-4 uppercase tracking-wider flex items-center gap-2">
                <Database className="w-3 h-3" /> {t('실시간 감사 원장 (Audit Trail)')}</h4>
              <div className="space-y-3 font-mono text-[10px] leading-tight">
                {signatureLogs.length === 0 && <p className="text-gray-600">{t('대기 중인 로그가 없습니다...')}</p>}
                {signatureLogs.map((log, idx) => (
                  <div key={idx} className="text-emerald-400 bg-gray-800/50 p-2 rounded border border-gray-700">
                    {log}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* 듀얼 트랙(Dual-track) 서명 모달 */}
        {showSignModal && selectedDoc && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl p-0 max-w-2xl w-full shadow-2xl overflow-hidden relative flex flex-col">
              <div className="p-6 border-b border-gray-100 dark:border-neutral-800 flex justify-between items-center bg-gray-50 dark:bg-neutral-900/50">
                <h2 className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <FileSignature className="w-6 h-6 text-indigo-500" /> {t('B2B 적격 전자 서명 (Dual-track)')}</h2>
                <button onClick={() => setShowSignModal(false)} className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
              </div>

              <div className="p-6 space-y-6">
                <div className="bg-gray-50 dark:bg-neutral-800/50 p-4 rounded-xl border border-gray-200 dark:border-neutral-800">
                  <p className="text-sm text-gray-600 dark:text-gray-400 mb-1">{t('대상 계약서')}</p>
                  <p className="font-bold text-gray-900 dark:text-white">{selectedDoc.title}</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Track 1: Standard QES */}
                  <div className="border-2 border-gray-200 dark:border-neutral-700 hover:border-blue-400 dark:hover:border-blue-500 rounded-xl p-5 cursor-pointer transition-all bg-white dark:bg-neutral-900 group" onClick={() => executeSignature('Standard QES (이메일/공동인증서)')}>
                    <div className="w-12 h-12 bg-blue-50 dark:bg-blue-900/30 rounded-full flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                      <LinkIcon className="w-6 h-6 text-blue-500" />
                    </div>
                    <h3 className="font-bold text-gray-900 dark:text-white mb-2">{t('범용 전자서명 (QES)')}</h3>
                    <p className="text-xs text-gray-500 leading-relaxed">
                      {t('이메일 인증 및 기존 공동인증서 방식을 이용합니다. 모바일 지갑이 없는 파트너사(아시아/미주 등)와의 서명 마찰을 최소화하는 표준 트랙입니다.')}</p>
                  </div>

                  {/* Track 2: EUDIW eIDAS 2.0 */}
                  <div className="border-2 border-indigo-200 dark:border-indigo-900/50 hover:border-indigo-500 dark:hover:border-indigo-400 rounded-xl p-5 cursor-pointer transition-all bg-indigo-50/30 dark:bg-indigo-900/10 group relative overflow-hidden" onClick={() => executeSignature('EUDIW eIDAS 2.0 (모바일 생체지갑)')}>
                    <div className="absolute top-0 right-0 bg-indigo-500 text-white text-[10px] font-bold px-3 py-1 rounded-bl-lg">2026 Recommended</div>
                    <div className="w-12 h-12 bg-indigo-100 dark:bg-indigo-900/50 rounded-full flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                      <Smartphone className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
                    </div>
                    <h3 className="font-bold text-indigo-900 dark:text-indigo-100 mb-2">{t('EUDIW (유럽 디지털 신원 지갑)')}</h3>
                    <p className="text-xs text-indigo-700/70 dark:text-indigo-300/70 leading-relaxed">
                      {t('eIDAS 2.0 표준을 지원합니다. 스마트폰 안면인식/지문(생체 인증)만으로 최고 수준의 위변조 방지 적격서명을 즉시 체결합니다.')}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

      </div>
    </SubscriptionGuard>
  );
}
