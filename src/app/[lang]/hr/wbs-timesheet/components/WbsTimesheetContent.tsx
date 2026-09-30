'use client';

import React, { useState } from 'react';
import SubscriptionGuard from '@/components/SubscriptionGuard';
import { ArrowLeft, Clock, CheckCircle2, Plus, Send, Check } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';
import { useWbsTimesheet, WbsTaskItem } from '@/hooks/hr/useWbsTimesheet';
import { RankType, RankWeight } from '@/constants/rankWeight';
import { hasPermission } from '@/utils/permissions';
import { canManageHr } from '@/utils/permissions/clientPermissions';
import ModalPortal from '@/components/common/ModalPortal';

export default function WbsTimesheetContent() {
  const lang = (useParams()?.lang as string) || 'ko';
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const { projects, tasks, loading, createTask, logHours, submitTask, approveTask } = useWbsTimesheet();

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState(''), [taskNameInput, setTaskNameInput] = useState('');
  const [assigneeUidInput, setAssigneeUidInput] = useState(''), [plannedHoursInput, setPlannedHoursInput] = useState('8');
  const [loggingTask, setLoggingTask] = useState<WbsTaskItem | null>(null), [logHoursInput, setLogHoursInput] = useState('4');

  const rw = appUser?.rank ? (RankWeight[appUser.rank as RankType] ?? 0) : 0;
  const isManager = rw >= RankWeight['팀장'] || canManageHr(appUser) || hasPermission(appUser, 'canWriteProduction');

  const totalActual = tasks.reduce((s, tk) => s + (tk.actual_hours || 0), 0);
  const totalPlanned = tasks.reduce((s, tk) => s + (tk.planned_hours || 0), 0);
  const hoursPct = totalPlanned > 0 ? Math.min(100, Math.round((totalActual / totalPlanned) * 100)) : 0;

  const handleOpenCreate = () => {
    if (projects.length > 0 && !selectedProjectId) setSelectedProjectId(projects[0].id);
    setAssigneeUidInput(appUser?.uid || '');
    setShowCreateModal(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskNameInput.trim()) return toast.error(t('과제명을 입력하세요.'));
    const proj = projects.find(p => p.id === selectedProjectId) || projects[0];
    if (!proj) return toast.error(t('프로젝트가 존재하지 않습니다.'));
    const planned = Number(plannedHoursInput);
    if (!planned || planned <= 0) return toast.error(t('계획 공수는 양수여야 합니다.'));

    const ok = await createTask({
      project_id: proj.id, project_name: proj.project_name, task_name: taskNameInput.trim(),
      assignee_uid: assigneeUidInput.trim() || appUser?.uid || '', planned_hours: planned,
    });
    if (ok) { setShowCreateModal(false); setTaskNameInput(''); }
  };

  const handleLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loggingTask) return;
    const h = Number(logHoursInput);
    if (!h || h < 0.5 || h > 24 || !Number.isInteger(h * 2)) return toast.error(t('투입 시간은 0.5~24시간 사이 0.5시간 단위여야 합니다.'));
    if (await logHours(loggingTask.id, h)) { setLoggingTask(null); setLogHoursInput('4'); }
  };

  return (
    <SubscriptionGuard moduleId="hr">
      <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#090A0F] text-neutral-900 dark:text-neutral-100 p-6 space-y-6 font-jakarta">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href={`/${lang}/dashboard`} className="p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div>
              <h1 className="text-xl font-bold">{t('프로젝트 WBS 타임시트 & 노무 공수 관리')}</h1>
              <p className="text-xs text-neutral-400">{t('실제 프로젝트 기반 일자별 공수 투입 및 승인 관리')}</p>
            </div>
          </div>
          {isManager && (
            <button onClick={handleOpenCreate} className="px-4 py-2 bg-blue-600 text-white font-bold text-xs rounded-xl flex items-center gap-1">
              <Plus className="w-4 h-4" />{t('과제 등록')}
            </button>
          )}
        </header>

        <div className="p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-2">
          <div className="flex justify-between items-center text-xs font-bold">
            <span className="text-neutral-400">{t('총 투입 공수')}: {totalActual}{t('시간')} / {t('계획')}: {totalPlanned}{t('시간')}</span>
            <span className={`px-2.5 py-0.5 rounded-full text-[11px] ${hoursPct >= 80 ? 'bg-amber-500/10 text-amber-500 border border-amber-500/20' : 'bg-emerald-500/10 text-emerald-500'}`}>
              {t('공수 진척도')} ({hoursPct}%)
            </span>
          </div>
          <div className="w-full h-3 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
            <div className={`h-full transition-all duration-500 ${hoursPct >= 80 ? 'bg-gradient-to-r from-amber-500 to-red-600' : 'bg-gradient-to-r from-blue-500 to-emerald-500'}`} style={{ width: `${hoursPct}%` }} />
          </div>
        </div>

        {loading ? (
          <div className="p-12 text-center text-xs text-neutral-400 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl">{t('타임시트 데이터를 불러오는 중입니다...')}</div>
        ) : tasks.length === 0 ? (
          <div className="p-12 text-center text-xs text-neutral-400 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl">{t('등록된 WBS 과제가 없습니다')}</div>
        ) : (
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden divide-y divide-neutral-100 dark:divide-neutral-800 text-xs">
            {tasks.map(tk => {
              const isMine = appUser?.uid === tk.assignee_uid;
              const md = (tk.actual_hours / 8).toFixed(2);
              return (
                <div key={tk.id} className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="font-bold flex items-center gap-2">
                      <span className="px-2 py-0.5 bg-blue-500/10 text-blue-500 rounded text-[10px]">{tk.project_name}</span>
                      {tk.task_name} ({tk.assignee_name})
                    </div>
                    <div className="text-[11px] text-neutral-400 mt-1">
                      {tk.id} | {t('투입시간')}: {tk.actual_hours}{t('시간')} <span className="text-blue-500 font-bold">({md} MD)</span> | {t('계획')}: {tk.planned_hours}{t('시간')}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {tk.status === 'OPEN' && isMine && (
                      <>
                        <button onClick={() => setLoggingTask(tk)} className="px-3 py-1.5 bg-blue-500/10 text-blue-500 border border-blue-500/30 font-bold rounded-lg flex items-center gap-1"><Clock className="w-3.5 h-3.5" />{t('공수 기록')}</button>
                        <button onClick={() => submitTask(tk.id)} className="px-3 py-1.5 bg-indigo-500/10 text-indigo-500 border border-indigo-500/30 font-bold rounded-lg flex items-center gap-1"><Send className="w-3.5 h-3.5" />{t('제출')}</button>
                      </>
                    )}
                    {tk.status === 'SUBMITTED' && isManager && (
                      <button onClick={() => approveTask(tk.id)} className="px-3 py-1.5 bg-amber-500/10 text-amber-500 border border-amber-500/30 font-bold rounded-lg flex items-center gap-1"><Check className="w-3.5 h-3.5" />{t('공수 승인')}</button>
                    )}
                    {tk.status === 'SUBMITTED' && !isManager && <span className="px-3 py-1 bg-amber-500/10 text-amber-500 font-bold rounded-lg flex items-center gap-1"><Clock className="w-3.5 h-3.5" />{t('승인 대기')}</span>}
                    {tk.status === 'APPROVED' && <span className="px-3 py-1 bg-emerald-500/10 text-emerald-500 font-bold rounded-lg flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" />{t('승인 완료')}</span>}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {loggingTask && (
          <ModalPortal>
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <form onSubmit={handleLog} className="w-full max-w-sm bg-white dark:bg-[#121318] text-neutral-900 dark:text-white rounded-3xl border border-neutral-200 dark:border-white/10 p-6 space-y-4 text-xs shadow-2xl">
              <h3 className="font-bold text-sm">{t('공수 투입 시간 기록')}</h3>
              <div className="p-3 bg-neutral-100 dark:bg-neutral-900 rounded-xl text-neutral-500 dark:text-neutral-400">
                <div>• {t('과제')}: {loggingTask.task_name}</div>
                <div>• {t('현재 누계 공수')}: {loggingTask.actual_hours}{t('시간')}</div>
              </div>
              <div>
                <label className="text-neutral-500 dark:text-neutral-400 block mb-1">{t('추가 투입 시간 (0.5~24시간, 0.5단위)')}</label>
                <input type="number" step="0.5" min="0.5" max="24" value={logHoursInput} onChange={e => setLogHoursInput(e.target.value)} className="w-full p-3 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-white/10 rounded-xl outline-none font-bold" required />
              </div>
              <div className="flex gap-2 pt-2">
                <button type="button" onClick={() => setLoggingTask(null)} className="flex-1 py-3 bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl">{t('취소')}</button>
                <button type="submit" className="flex-1 py-3 bg-blue-600 text-white font-bold rounded-xl shadow-lg">{t('시간 추가')}</button>
              </div>
            </form>
          </div>
          </ModalPortal>
        )}

        {showCreateModal && (
          <ModalPortal>
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <form onSubmit={handleCreate} className="w-full max-w-sm bg-white dark:bg-[#121318] text-neutral-900 dark:text-white rounded-3xl border border-neutral-200 dark:border-white/10 p-6 space-y-4 text-xs shadow-2xl">
              <h3 className="font-bold text-sm">{t('신규 WBS 과제 등록')}</h3>
              <div>
                <label className="text-neutral-500 dark:text-neutral-400 block mb-1">{t('프로젝트 선택')}</label>
                <select value={selectedProjectId} onChange={e => setSelectedProjectId(e.target.value)} className="w-full p-3 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-white/10 rounded-xl outline-none font-bold">
                  {projects.map(p => (<option key={p.id} value={p.id}>{p.project_name}</option>))}
                  {projects.length === 0 && <option value="">{t('기본 프로젝트')}</option>}
                </select>
              </div>
              <div>
                <label className="text-neutral-500 dark:text-neutral-400 block mb-1">{t('과제명')}</label>
                <input type="text" value={taskNameInput} onChange={e => setTaskNameInput(e.target.value)} placeholder={t('예: API 백엔드 모듈 개발')} className="w-full p-3 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-white/10 rounded-xl outline-none font-bold" required />
              </div>
              <div>
                <label className="text-neutral-500 dark:text-neutral-400 block mb-1">{t('담당자 UID')}</label>
                <input type="text" value={assigneeUidInput} onChange={e => setAssigneeUidInput(e.target.value)} placeholder={t('담당자 User UID')} className="w-full p-3 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-white/10 rounded-xl outline-none font-bold" required />
              </div>
              <div>
                <label className="text-neutral-500 dark:text-neutral-400 block mb-1">{t('계획 공수 (시간)')}</label>
                <input type="number" value={plannedHoursInput} onChange={e => setPlannedHoursInput(e.target.value)} className="w-full p-3 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-white/10 rounded-xl outline-none font-bold" required />
              </div>
              <div className="flex gap-2 pt-2">
                <button type="button" onClick={() => setShowCreateModal(false)} className="flex-1 py-3 bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl">{t('취소')}</button>
                <button type="submit" className="flex-1 py-3 bg-blue-600 text-white font-bold rounded-xl">{t('과제 생성')}</button>
              </div>
            </form>
          </div>
          </ModalPortal>
        )}
      </div>
    </SubscriptionGuard>
  );
}
