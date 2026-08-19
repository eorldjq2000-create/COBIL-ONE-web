"use client";

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Calendar, Clock, CheckCircle, AlertCircle, Sparkles, BookOpen } from 'lucide-react';
import HelpTooltip from '@/components/common/HelpTooltip';
import { useGuideTour } from '@/contexts/GuideTourContext';

export interface GanttTask {
  id: string;
  name: string;
  processCode: string;
  startDay: number; // 1 ~ 30
  durationDays: number;
  progress: number; // 0 ~ 100
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'DELAYED';
  assignedTo: string;
}

interface ProductionGanttChartProps {
  tasks?: GanttTask[];
  totalDays?: number;
}

const DEFAULT_TASKS: GanttTask[] = [
  { id: 'T-1', name: '원자재 입고 및 수입검사', processCode: 'PROC-IN', startDay: 1, durationDays: 3, progress: 100, status: 'COMPLETED', assignedTo: '김자재' },
  { id: 'T-2', name: 'PCB SMT 실장 공정', processCode: 'PROC-SMT', startDay: 4, durationDays: 6, progress: 80, status: 'IN_PROGRESS', assignedTo: '이생산' },
  { id: 'T-3', name: '외장 기구 사출 및 조립', processCode: 'PROC-ASSY', startDay: 8, durationDays: 7, progress: 30, status: 'IN_PROGRESS', assignedTo: '박조립' },
  { id: 'T-4', name: '기능 에이징 & 신뢰성 시험', processCode: 'PROC-TEST', startDay: 14, durationDays: 5, progress: 0, status: 'PENDING', assignedTo: '최품질' },
  { id: 'T-5', name: '최종 포장 및 출하 대기', processCode: 'PROC-SHIP', startDay: 19, durationDays: 4, progress: 0, status: 'PENDING', assignedTo: '정출하' },
];

export default function ProductionGanttChart({ tasks = DEFAULT_TASKS, totalDays = 24 }: ProductionGanttChartProps) {
  const { t } = useLanguage();
  const { startTour, openManual } = useGuideTour();
  const [selectedTask, setSelectedTask] = useState<GanttTask | null>(null);

  const handleStartGanttTour = () => {
    startTour([
      {
        title: t("🏭 실시간 공정 간트차트 1분 가이드"),
        description: t("다단계 공정별 착수 일자(D+Day)와 소요 기간, 담당자 및 실시간 작업 진행률(%)을 타임라인으로 조율합니다."),
        moduleKey: "production",
      },
      {
        title: t("📅 D+Day 타임라인 그리드"),
        description: t("일자별 공정 진행 바의 길이와 위치를 통해 병목 공정 및 납기 일정을 한눈에 파악할 수 있습니다."),
        moduleKey: "production",
      },
      {
        title: t("🔍 공정 바 클릭 상세 정보"),
        description: t("각 공정 바를 클릭하면 하단에 상세 공정 코드와 소요 일수, 실시간 진행률이 표출됩니다."),
        moduleKey: "production",
      },
    ]);
  };

  const getStatusColor = (status: GanttTask['status']) => {
    switch (status) {
      case 'COMPLETED':
        return 'bg-emerald-500 text-white';
      case 'IN_PROGRESS':
        return 'bg-blue-600 text-white';
      case 'DELAYED':
        return 'bg-rose-500 text-white';
      default:
        return 'bg-neutral-300 dark:bg-neutral-700 text-neutral-800 dark:text-neutral-200';
    }
  };

  const daysArray = Array.from({ length: totalDays }, (_, i) => i + 1);

  return (
    <div className="w-full bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 space-y-4 shadow-sm">
      {/* 헤더 */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-neutral-200 dark:border-neutral-800 pb-4">
        <div>
          <h3 className="text-base font-bold flex items-center gap-2">
            <Calendar className="w-5 h-5 text-indigo-600" />
            {t('실시간 생산 공정 스케줄러 (Gantt Schedule)')}
            <HelpTooltip
              title={t('공정 간트차트')}
              text={t('각 생산 오더별 공정 시작일(D+Day)과 소요 기간, 담당자 및 실시간 작업 진행률(%)을 시각적으로 파악합니다.')}
            />
          </h3>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            {t('공정별 착수 일자, 진행률 및 지연 현황을 실시간 타임라인으로 모니터링합니다.')}
          </p>
        </div>
        <div className="flex items-center flex-wrap gap-2">
          {/* 가이드 투어 & 매뉴얼 버튼 */}
          <button
            type="button"
            onClick={handleStartGanttTour}
            className="flex items-center gap-1 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 px-3 py-1.5 rounded-lg text-xs font-bold transition border border-indigo-200 dark:border-indigo-800"
          >
            <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            {t('✨ 간트 1분 투어 ?')}
          </button>

          <button
            type="button"
            onClick={() => openManual('production')}
            className="flex items-center gap-1 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 px-3 py-1.5 rounded-lg text-xs font-bold transition"
          >
            <BookOpen className="w-3.5 h-3.5 text-neutral-500" />
            {t('📖 MES 매뉴얼')}
          </button>

          <div className="flex items-center gap-2 text-xs pl-2 border-l border-neutral-200 dark:border-neutral-700">
            <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-emerald-500" /> {t('완료')}</span>
            <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-blue-600" /> {t('진행중')}</span>
            <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-neutral-300 dark:bg-neutral-700" /> {t('대기')}</span>
          </div>
        </div>
      </div>

      {/* 간트 차트 그리드 */}
      <div className="overflow-x-auto">
        <div className="min-w-[700px] text-xs">
          {/* 타임라인 헤더 (일자) */}
          <div className="grid grid-cols-12 gap-1 border-b border-neutral-200 dark:border-neutral-800 pb-2 font-mono text-neutral-400 font-semibold">
            <div className="col-span-4 pl-2">{t('공정명 / 담당자')}</div>
            <div className="col-span-8 grid grid-cols-12 text-center text-[10px]">
              {daysArray.slice(0, 12).map(d => (
                <div key={d}>D+{d}</div>
              ))}
            </div>
          </div>

          {/* 타스크 행 목록 */}
          <div className="divide-y divide-neutral-100 dark:divide-neutral-800/60 pt-1">
            {tasks.map(task => {
              const leftPercent = Math.min(100, ((task.startDay - 1) / totalDays) * 100);
              const widthPercent = Math.min(100, (task.durationDays / totalDays) * 100);

              return (
                <div
                  key={task.id}
                  onClick={() => setSelectedTask(task)}
                  className="grid grid-cols-12 gap-1 py-3 items-center hover:bg-neutral-50 dark:hover:bg-neutral-800/40 rounded-lg cursor-pointer transition px-1"
                >
                  <div className="col-span-4 flex items-center gap-2">
                    <div className="font-semibold text-xs truncate">{task.name}</div>
                    <span className="text-[10px] px-1.5 py-0.5 bg-neutral-100 dark:bg-neutral-800 text-neutral-500 rounded font-mono">
                      {task.assignedTo}
                    </span>
                  </div>
                  <div className="col-span-8 relative h-7 bg-neutral-100 dark:bg-neutral-800/50 rounded-lg overflow-hidden flex items-center">
                    <div
                      style={{
                        marginLeft: `${leftPercent}%`,
                        width: `${widthPercent}%`,
                      }}
                      className={`h-5 rounded-md px-2 flex items-center justify-between text-[10px] font-bold shadow-sm transition-all ${getStatusColor(
                        task.status
                      )}`}
                    >
                      <span className="truncate">{task.progress}%</span>
                      <Clock className="w-3 h-3 opacity-80" />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 선택된 타스크 상세 미니 바 */}
      {selectedTask && (
        <div className="p-3 bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-200 dark:border-neutral-700 rounded-xl text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-indigo-500" />
            <span className="font-bold">{selectedTask.name}</span>
            <span className="text-neutral-500 font-mono">({selectedTask.processCode})</span>
          </div>
          <div className="flex items-center gap-3 text-neutral-500">
            <span>착수: D+{selectedTask.startDay}</span>
            <span>소요: {selectedTask.durationDays}일</span>
            <span className="font-bold text-indigo-600 dark:text-indigo-400">진행률 {selectedTask.progress}%</span>
          </div>
        </div>
      )}
    </div>
  );
}
