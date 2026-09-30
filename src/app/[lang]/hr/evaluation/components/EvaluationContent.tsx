'use client';

import React, { useState, useEffect } from 'react';
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth } from '@/contexts/AuthContext';
import { canReadHrEvaluations } from '@/utils/permissions/hrReadGuards';
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from 'sonner';

import { collection, query, onSnapshot, doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import ModalPortal from '@/components/common/ModalPortal';

type EvaluatorType = 'PEER' | 'MANAGER' | 'SELF';
type Grade = 'S' | 'A' | 'B' | 'C' | 'D';

interface EvaluationItem {
  id: string;
  workerName: string;
  rank: string;
  achievementScore: number; // 50점 만점
  competencyScore: number;  // 50점 만점
  evaluatorType: EvaluatorType;
  evaluatorName: string;
}

function calculateGrade(totalScore: number): Grade {
  if (totalScore >= 90) return 'S';
  if (totalScore >= 80) return 'A';
  if (totalScore >= 70) return 'B';
  if (totalScore >= 60) return 'C';
  return 'D';
}

export default function EvaluationContent() {
  const params = useParams();
  const lang = (params?.lang as string) || 'ko';
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [evaluations, setEvaluations] = useState<EvaluationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedEval, setSelectedEval] = useState<EvaluationItem | null>(null);
  const [achieveInput, setAchieveInput] = useState('45'); const [compInput, setCompInput] = useState('42');

  const canRead = canReadHrEvaluations(appUser);

  // Firestore 실시간 구독 및 cleanup 메모리 보호
  useEffect(() => {
    if (!appUser?.company_code || !canRead) {
      setLoading(false);
      return;
    }

    const company_code = appUser.company_code;
    const q = query(collection(db, 'Companies', company_code, 'HrEvaluations'));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: EvaluationItem[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<EvaluationItem, 'id'>),
        }));
        setEvaluations(list);
        setLoading(false);
      },
      (error) => {
        console.error('[HR Evaluations] Subscription error:', error);
        setLoading(false);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [appUser?.company_code]);

  const handleUpdateEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEval || !appUser?.company_code) return;

    const ach = Math.min(50, Math.max(0, Number(achieveInput) || 0));
    const cmp = Math.min(50, Math.max(0, Number(compInput) || 0));
    const evaluatorName = appUser?.user_name || '평가자';

    try {
      const evalRef = doc(db, 'Companies', appUser.company_code, 'HrEvaluations', selectedEval.id);
      await setDoc(evalRef, {
        workerName: selectedEval.workerName,
        rank: selectedEval.rank,
        achievementScore: ach,
        competencyScore: cmp,
        evaluatorType: selectedEval.evaluatorType || 'MANAGER',
        evaluatorName: evaluatorName,
        updated_at: serverTimestamp(),
        updated_by: appUser.uid,
      }, { merge: true });

      const total = ach + cmp; const grade = calculateGrade(total);
      toast.success(t(`[${selectedEval.workerName}] 360도 평가 반영 완료: 총점 ${total}점 (${grade}등급)`));
      setSelectedEval(null);
    } catch (err: any) {
      console.error('[HR Evaluation Save Error]', err);
      toast.error(t('평가 저장 중 오류가 발생했습니다: ') + err.message);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#090A0F] text-neutral-900 dark:text-neutral-100 p-6 space-y-6 font-jakarta">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href={`/${lang}/dashboard`} className="p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-xl font-bold">{t('인사 평가 & 360도 고과 대시보드')}</h1>
            <p className="text-xs text-neutral-400">{t('업적/역량 점수 합산 및 절대평가 S/A/B/C/D 등급 산출')}</p>
          </div>
        </div>
        <span className="px-3 py-1 bg-amber-500/10 text-amber-500 font-bold text-xs rounded-full border border-amber-500/20">{t('360도 다면평가')}</span>
      </header>

      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden divide-y divide-neutral-100 dark:divide-neutral-800 text-xs">
        {loading ? (
          <div className="p-8 text-center text-neutral-400 font-bold">{t('인사 평가 데이터를 불러오는 중...')}</div>
        ) : !canRead ? (
          <div className="p-8 text-center text-neutral-400 font-bold">{t('접근 권한이 없습니다')}</div>
        ) : evaluations.length === 0 ? (
          <div className="p-8 text-center text-neutral-400 font-bold">{t('등록된 인사 평가 대상자가 없습니다.')}</div>
        ) : (
          evaluations.map(ev => {
            const total = ev.achievementScore + ev.competencyScore; const grade = calculateGrade(total);
            return (
              <div key={ev.id} className="p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="font-bold flex items-center gap-2">
                    <span className="px-2 py-0.5 bg-neutral-100 dark:bg-neutral-800 text-neutral-500 text-[10px] rounded">{ev.rank}</span>
                    {ev.workerName} ({t('업적')}: {ev.achievementScore}점 | {t('역량')}: {ev.competencyScore}점)
                  </div>
                  <div className="text-[11px] text-neutral-400 mt-1">
                    {ev.id} | {t('평가자')}: {ev.evaluatorName} ({ev.evaluatorType})
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span className={`px-3 py-1 font-black text-sm rounded-lg ${grade === 'S' ? 'bg-amber-500/10 text-amber-500' : grade === 'A' ? 'bg-emerald-500/10 text-emerald-500' : 'bg-blue-500/10 text-blue-500'}`}>
                    {grade} {t('등급')} ({total}{t('점')})
                  </span>
                  <button onClick={() => { setSelectedEval(ev); setAchieveInput(String(ev.achievementScore)); setCompInput(String(ev.competencyScore)); }} className="px-3 py-1.5 bg-blue-600 text-white font-bold rounded-lg hover:bg-blue-500">
                    {t('평가 입력')}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {selectedEval && (
        <ModalPortal>
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleUpdateEvaluation} className="w-full max-w-sm bg-[#121318] text-white rounded-3xl border border-white/10 p-6 space-y-4 text-xs shadow-2xl">
            <h3 className="font-bold text-sm">{selectedEval.workerName} ({selectedEval.rank}) - {t('360도 평가 입력')}</h3>
            <div>
              <label htmlFor="page-input-1" className="text-neutral-400 block mb-1">{t('업적 성과 점수 (0~50점)')}</label>
              <input id="page-input-1" type="number" min="0" max="50" value={achieveInput} onChange={e => setAchieveInput(e.target.value)} className="w-full p-3 bg-neutral-900 border border-white/10 rounded-xl outline-none text-white font-bold" required />
            </div>
            <div>
              <label htmlFor="page-input-2" className="text-neutral-400 block mb-1">{t('역량 점수 (0~50점)')}</label>
              <input id="page-input-2" type="number" min="0" max="50" value={compInput} onChange={e => setCompInput(e.target.value)} className="w-full p-3 bg-neutral-900 border border-white/10 rounded-xl outline-none text-white font-bold" required />
            </div>
            <div className="flex gap-2 pt-2">
              <button type="button" onClick={() => setSelectedEval(null)} className="flex-1 py-3 bg-neutral-800 text-neutral-300 font-bold rounded-xl">{t('취소')}</button>
              <button type="submit" className="flex-1 py-3 bg-blue-600 text-white font-bold rounded-xl shadow-lg">{t('평가 반영')}</button>
            </div>
          </form>
        </div>
        </ModalPortal>
      )}
    </div>
  );
}
