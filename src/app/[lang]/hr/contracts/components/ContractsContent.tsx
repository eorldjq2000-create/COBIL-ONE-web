'use client';

import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock, Plus, Send, FileText, ShieldCheck, Printer } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';
import { useEmploymentContracts, EmploymentContract } from '@/hooks/hr/useEmploymentContracts';
import { ContractType, WageType } from '@/validators/hrContract.schema';
import { canManageHr } from '@/utils/permissions/clientPermissions';
import ModalPortal from '@/components/common/ModalPortal';
import ContractPrintModal from './ContractPrintModal';

export default function ContractsContent() {
  const lang = (useParams()?.lang as string) || 'ko';
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const { contracts, loading, createContract, sendContract, signContract } = useEmploymentContracts();
  const [showModal, setShowModal] = useState(false);
  const [empUid, setEmpUid] = useState(''), [cType, setCType] = useState<ContractType>('정규직'), [wType, setWType] = useState<WageType>('월급');
  const [wAmount, setWAmount] = useState('3200000'), [hours, setHours] = useState('40'), [sDate, setSDate] = useState(new Date().toISOString().slice(0, 10));
  const [eDate, setEDate] = useState(''), [duties, setDuties] = useState('업무 일반 및 담당 직무 수행');
  const [signingContract, setSigningContract] = useState<EmploymentContract | null>(null), [agreeCheck, setAgreeCheck] = useState(false);
  const [printingContract, setPrintingContract] = useState<EmploymentContract | null>(null);
  const isHrAdmin = canManageHr(appUser);
  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empUid.trim()) return toast.error(t('직원 UID를 입력하세요.'));
    const wage = Number(wAmount), h = Number(hours);
    if (!wage || wage <= 0) return toast.error(t('급여액은 양수여야 합니다.'));
    if (!h || h < 1 || h > 52) return toast.error(t('주 소정근로시간은 1~52시간 범위여야 합니다.'));
    const ok = await createContract({
      employee_uid: empUid.trim(), contract_type: cType, wage_type: wType, wage_amount: wage,
      work_hours_per_week: h, start_date: sDate, end_date: eDate.trim() || null, duties: duties.trim() || '업무 일반',
    });
    if (ok) { setShowModal(false); setEmpUid(''); }
  };
  const handleSign = async () => {
    if (!signingContract || !agreeCheck) return toast.error(t('계약서 내용 확인 및 동의에 체크해주세요.'));
    if (await signContract(signingContract.id)) { setSigningContract(null); setAgreeCheck(false); }
  };
  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#090A0F] text-neutral-900 dark:text-neutral-100 p-6 space-y-6 font-jakarta">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href={`/${lang}/dashboard`} className="p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-xl font-bold">{t('전자 근로계약서 관리')}</h1>
            <p className="text-xs text-neutral-400">{t('근로기준법 필수 항목 및 전자서명 감사 이력 트랙')}</p>
          </div>
        </div>
        {isHrAdmin && (
          <button onClick={() => setShowModal(true)} className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-xl shadow-md flex items-center gap-1.5">
            <Plus className="w-4 h-4" />{t('신규 계약서 작성')}
          </button>
        )}
      </header>
      {loading ? (
        <div className="p-12 text-center text-xs text-neutral-400 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl">{t('근로계약서 목록을 불러오는 중입니다...')}</div>
      ) : contracts.length === 0 ? (
        <div className="p-12 text-center text-xs text-neutral-400 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl flex flex-col items-center gap-2">
          <FileText className="w-8 h-8 text-neutral-300 dark:text-neutral-700" /><span>{t('등록된 근로계약서가 없습니다')}</span>
        </div>
      ) : (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden divide-y divide-neutral-100 dark:divide-neutral-800 text-xs">
          {contracts.map(c => {
            const isMine = appUser?.uid === c.employee_uid;
            return (
              <div key={c.id} className="p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="font-bold flex items-center gap-2">
                    <span className="px-2 py-0.5 bg-blue-500/10 text-blue-500 rounded text-[10px]">{c.contract_type}</span>
                    {c.employee_name} 사원 ({formatCurrency(c.wage_amount)}/{c.wage_type})
                  </div>
                  <div className="text-[11px] text-neutral-400 mt-1">
                    {c.id} | {t('소정근로시간')}: {c.work_hours_per_week}{t('시간/주')} | {t('시작일')}: {c.start_date} {c.end_date ? `~ ${c.end_date}` : `(${t('무기계약')})`} | {c.duties}
                    {c.signed_at && <span className="text-emerald-500 ml-2 font-medium">| {t('서명일시')}: {c.signed_at} ({c.sign_ip || 'IP 기록됨'})</span>}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {c.status === 'DRAFT' && isHrAdmin && (
                    <button onClick={() => sendContract(c.id)} className="px-3 py-1.5 bg-indigo-500/10 text-indigo-500 border border-indigo-500/30 font-bold rounded-lg flex items-center gap-1">
                      <Send className="w-3.5 h-3.5" />{t('서명 요청 발송')}
                    </button>
                  )}
                  {c.status === 'SENT' && isMine && (
                    <button onClick={() => { setSigningContract(c); setAgreeCheck(false); }} className="px-3 py-1.5 bg-amber-500/10 text-amber-500 border border-amber-500/30 font-bold rounded-lg flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />{t('전자서명 실행')}
                    </button>
                  )}
                  {c.status === 'SENT' && !isMine && <span className="px-3 py-1 bg-amber-500/10 text-amber-500 font-bold rounded-lg flex items-center gap-1"><Clock className="w-3.5 h-3.5" />{t('서명 대기 중')}</span>}
                  {c.status === 'SIGNED' && (
                    <div className="flex items-center gap-1.5">
                      <span className="px-3 py-1 bg-emerald-500/10 text-emerald-500 font-bold rounded-lg flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" />{t('서명 완료')}</span>
                      <button
                        type="button"
                        onClick={() => setPrintingContract(c)}
                        className="px-2.5 py-1 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 font-bold rounded-lg flex items-center gap-1 border border-neutral-300"
                      ><Printer className="w-3.5 h-3.5" />{t('PDF')}</button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {signingContract && (
        <ModalPortal>
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#121318] text-neutral-900 dark:text-white rounded-3xl border border-neutral-200 dark:border-white/10 p-6 space-y-4 text-xs shadow-2xl">
            <div className="flex items-center gap-2"><ShieldCheck className="w-5 h-5 text-blue-500" /><h3 className="font-bold text-sm">{t('근로계약서 전자서명')}</h3></div>
            <div className="p-4 bg-neutral-50 dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-white/5 space-y-1.5 text-neutral-600 dark:text-neutral-300">
              <div>• <strong>{t('계약 대상자')}</strong>: {signingContract.employee_name}</div>
              <div>• <strong>{t('고용 형태')}</strong>: {signingContract.contract_type} ({signingContract.wage_type} {formatCurrency(signingContract.wage_amount)})</div>
              <div>• <strong>{t('근무 시간')}</strong>: 주 {signingContract.work_hours_per_week}시간</div>
              <div>• <strong>{t('계약 기간')}</strong>: {signingContract.start_date} ~ {signingContract.end_date || t('무기계약')}</div>
              <div>• <strong>{t('담당 업무')}</strong>: {signingContract.duties}</div>
            </div>
            <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-600 dark:text-amber-400 space-y-1">
              <div className="font-bold">{t('안내')}</div>
              <div>{t('전자서명 실행 시 접속 IP 주소, 브라우저 정보, 서명 시각이 감사 로그(Audit Log)에 안전하게 영구 기록됩니다.')}</div>
            </div>
            <label className="flex items-center gap-2 cursor-pointer pt-1 font-bold">
              <input type="checkbox" checked={agreeCheck} onChange={e => setAgreeCheck(e.target.checked)} className="w-4 h-4 rounded text-blue-600" />
              <span>{t('본 계약서 내용을 확인했으며 동의합니다')}</span>
            </label>
            <div className="flex gap-2 pt-2">
              <button type="button" onClick={() => setSigningContract(null)} className="flex-1 py-3 bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl">{t('취소')}</button>
              <button type="button" onClick={handleSign} disabled={!agreeCheck} className="flex-1 py-3 bg-blue-600 disabled:opacity-40 text-white font-bold rounded-xl shadow-lg">{t('서명 완료')}</button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}
      {showModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleCreate} className="w-full max-w-md bg-white dark:bg-[#121318] text-neutral-900 dark:text-white rounded-3xl border border-neutral-200 dark:border-white/10 p-6 space-y-4 text-xs shadow-2xl">
            <h3 className="font-bold text-sm">{t('표준 근로계약서 작성')}</h3>
            <div>
              <label className="text-neutral-500 dark:text-neutral-400 block mb-1">{t('사원 UID')}</label>
              <input type="text" value={empUid} onChange={e => setEmpUid(e.target.value)} placeholder={t('직원의 User UID 입력')} className="w-full p-3 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-white/10 rounded-xl outline-none font-bold" required />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-neutral-500 dark:text-neutral-400 block mb-1">{t('계약 형태')}</label>
                <select value={cType} onChange={e => setCType(e.target.value as ContractType)} className="w-full p-3 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-white/10 rounded-xl outline-none font-bold">
                  <option value="정규직">{t('정규직')}</option><option value="계약직">{t('계약직')}</option><option value="단시간">{t('단시간')}</option><option value="일용">{t('일용')}</option>
                </select>
              </div>
              <div>
                <label className="text-neutral-500 dark:text-neutral-400 block mb-1">{t('급여 형태')}</label>
                <select value={wType} onChange={e => setWType(e.target.value as WageType)} className="w-full p-3 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-white/10 rounded-xl outline-none font-bold">
                  <option value="월급">{t('월급')}</option><option value="시급">{t('시급')}</option><option value="연봉">{t('연봉')}</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-neutral-500 dark:text-neutral-400 block mb-1">{t('급여액 (원)')}</label>
                <input type="number" value={wAmount} onChange={e => setWAmount(e.target.value)} className="w-full p-3 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-white/10 rounded-xl outline-none font-bold" required />
              </div>
              <div>
                <label className="text-neutral-500 dark:text-neutral-400 block mb-1">{t('소정근로시간 (주당)')}</label>
                <input type="number" value={hours} min={1} max={52} onChange={e => setHours(e.target.value)} className="w-full p-3 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-white/10 rounded-xl outline-none font-bold" required />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-neutral-500 dark:text-neutral-400 block mb-1">{t('계약 시작일')}</label>
                <input type="date" value={sDate} onChange={e => setSDate(e.target.value)} className="w-full p-3 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-white/10 rounded-xl outline-none font-bold" required />
              </div>
              <div>
                <label className="text-neutral-500 dark:text-neutral-400 block mb-1">{t('계약 종료일 (선택)')}</label>
                <input type="date" value={eDate} onChange={e => setEDate(e.target.value)} className="w-full p-3 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-white/10 rounded-xl outline-none font-bold" />
              </div>
            </div>
            <div>
              <label className="text-neutral-500 dark:text-neutral-400 block mb-1">{t('담당 업무')}</label>
              <input type="text" value={duties} onChange={e => setDuties(e.target.value)} className="w-full p-3 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-white/10 rounded-xl outline-none font-bold" required />
            </div>
            <div className="flex gap-2 pt-2">
              <button type="button" onClick={() => setShowModal(false)} className="flex-1 py-3 bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl">{t('취소')}</button>
              <button type="submit" className="flex-1 py-3 bg-blue-600 text-white font-bold rounded-xl shadow-lg">{t('계약서 생성')}</button>
            </div>
          </form>
        </div>
        </ModalPortal>
      )}
      {printingContract && <ContractPrintModal contract={printingContract} onClose={() => setPrintingContract(null)} />}
    </div>
  );
}
