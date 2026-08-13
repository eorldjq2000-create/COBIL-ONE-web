"use client";

import React, { useState, useEffect } from 'react';
import { X, Send } from 'lucide-react';
import { toast } from 'sonner';
import { db } from '@/lib/firebase';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { RankWeight } from '@/contexts/AuthContext';
import { ApprovalStep } from '@/hooks/usePurchaseOrders';
import { useLanguage } from "@/contexts/LanguageContext";
import R2Uploader from '@/components/common/R2Uploader';

interface ApprovalFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: any, approvalLine: ApprovalStep[]) => Promise<void>;
  appUser: any;
}

const DOC_TYPES = ['업무보고서', '기안서', '휴가신청서', '발주결재', '계약승인요청', '기타'];

const LEAVE_TYPES = [
  { id: 'ANNUAL_DAY', label: '연차 (일 단위)' },
  { id: 'ANNUAL_HOUR', label: '시간 단위 연차 (2027.6.10 시행)' },
  { id: 'HALF_AM', label: '반차 (오전 - 4시간)' },
  { id: 'HALF_PM', label: '반차 (오후 - 4시간)' },
  { id: 'SHORT_PARENTAL', label: '단기 육아휴직 (2026.8.20 시행)' },
  { id: 'MATERNITY_SPOUSE', label: '배우자 출산전후휴가 (2026.9.18 시행)' },
  { id: 'MISCARRIAGE_SPOUSE', label: '배우자 유산·사산휴가 (2026.9.18 시행)' },
  { id: 'INFERTILITY', label: '난임치료휴가 (2026.11.27 시행)' },
  { id: 'SICK', label: '병가' },
  { id: 'CONDOLE', label: '경조사' },
  { id: 'PUBLIC', label: '공가' }
];

export default function ApprovalFormModal({
  isOpen,
  onClose,
  onSubmit,
  appUser
}: ApprovalFormModalProps) {
    const { t } = useLanguage();
  const [docType, setDocType] = useState('기안서');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [amount, setAmount] = useState('');
  const [leaveType, setLeaveType] = useState('ANNUAL_DAY');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const [leaveHours, setLeaveHours] = useState('1'); 
  const [isEnterpriseAuto, setIsEnterpriseAuto] = useState(false);
  const [fileAttachmentUrl, setFileAttachmentUrl] = useState<string>('');
  const [processing, setProcessing] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>('');

  // 다중 결재선 상태 관리
  const [availableStaff, setAvailableStaff] = useState<any[]>([]);
  const [selectedApproverIds, setSelectedApproverIds] = useState<string[]>([]);

  // 1. 동일 지점 상급자 및 임원 목록 불러오기 & 기본 결재선 세팅 (대리->과장->부장)
  useEffect(() => {
    if (!isOpen || !appUser?.company_code) return;
    setIdempotencyKey(crypto.randomUUID());
    const fetchStaff = async () => {
      try {
        const q = query(collection(db, "Users"), where("company_code", "==", appUser.company_code), where("is_approved", "==", true));
        const snap = await getDocs(q);
        const staff = snap.docs.map(d => ({ id: d.id, ...d.data() } as any)).filter((s: any) => {
          if (s.id === appUser.uid) return false;
          const isHQAdmin = RankWeight[s.rank || '사원'] >= 50 || s.role === 'master';
          const isSameBranchHigherRank = s.branch === appUser.branch && RankWeight[s.rank || '사원'] >= RankWeight[appUser.rank || '사원'];
          return isHQAdmin || isSameBranchHigherRank;
        });
        setAvailableStaff(staff);

        // 기본 결재선 자동 세팅 (대리, 과장, 부장)
        const defaults = staff.filter((s: any) => s.branch === appUser.branch && ['대리', '과장', '부장'].includes(s.rank));
        const defaultIds = defaults.map((s: any) => s.id);
        
        // 정렬
        defaultIds.sort((a, b) => {
          const staffA = staff.find((s: any) => s.id === a);
          const staffB = staff.find((s: any) => s.id === b);
          return RankWeight[staffA?.rank || '사원'] - RankWeight[staffB?.rank || '사원'];
        });
        
        setSelectedApproverIds(defaultIds);

      } catch (err) {
        console.error("Staff fetch error", err);
      }
    };
    fetchStaff();
  }, [appUser, isOpen]);

  // 2. 휴가신청서 선택 시 자동 제목 세팅
  useEffect(() => {
    if (docType === '휴가신청서') {
      const selectedLeaveLabel = LEAVE_TYPES.find(l => l.id === leaveType)?.label || '';
      setTitle(`${appUser?.user_name || '기안자'} 휴가 신청 (${selectedLeaveLabel})`);
    } else {
      setTitle('');
    }
  }, [docType, leaveType, appUser]);

  const handleApproverSelect = (uid: string) => {
    if (!uid) return;
    if (selectedApproverIds.includes(uid)) return;
    const newIds = [...selectedApproverIds, uid];
    
    // UI 강제 정렬: RankWeight 오름차순
    newIds.sort((a, b) => {
      const staffA = availableStaff.find(s => s.id === a);
      const staffB = availableStaff.find(s => s.id === b);
      return RankWeight[staffA?.rank || '사원'] - RankWeight[staffB?.rank || '사원'];
    });
    setSelectedApproverIds(newIds);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setProcessing(true);

    const approvalLine: ApprovalStep[] = selectedApproverIds.map(uid => {
      const s = availableStaff.find(x => x.id === uid);
      return {
        uid: s.id,
        name: s.user_name || '이름 없음',
        rank: s.rank || '사원',
        status: "PENDING"
      };
    });

    if (approvalLine.length === 0) {
      if (availableStaff.length > 0) {
        toast.error("최소 1명 이상의 결재권자를 지정해주세요.");
        setProcessing(false);
        return;
      } else {
        toast.info("지정 가능한 동료가 없어 대표님 단독 승인으로 상신됩니다.");
      }
    }

    try {
      if (docType === '휴가신청서') {
        if (!startDate) {
          toast.error("휴가 시작일을 입력해주세요.");
          setProcessing(false);
          return;
        }
        
        const isAnnualHour = leaveType === 'ANNUAL_HOUR';
        const finalHours = isAnnualHour ? Number(leaveHours || 1) : (leaveType.startsWith('HALF') ? 4 : 8);
        const selectedLeaveLabel = LEAVE_TYPES.find(l => l.id === leaveType)?.label || '';
        
        await onSubmit({
          idempotency_key: idempotencyKey || crypto.randomUUID(),
          doc_type: '휴가신청서',
          leave_type: selectedLeaveLabel,
          start_date: startDate,
          end_date: isAnnualHour ? startDate : (endDate || startDate),
          reason: reason || '',
          leave_hours: finalHours,
          title: `${appUser?.user_name || '기안자'} 휴가 신청 (${selectedLeaveLabel})`,
          content: `유형: ${selectedLeaveLabel}\n기간: ${startDate} ~ ${isAnnualHour ? startDate : (endDate || startDate)}\n사용 시간: ${finalHours}시간\n사유: ${reason}`,
          amount: null
        }, approvalLine);
      } else {
        if (!title.trim()) {
          toast.error("제목을 기입해주세요.");
          setProcessing(false);
          return;
        }
        await onSubmit({
          idempotency_key: idempotencyKey || crypto.randomUUID(),
          doc_type: docType,
          title,
          content,
          amount: amount ? Number(amount) : null,
          is_enterprise_auto: isEnterpriseAuto,
          attached_file_url: fileAttachmentUrl || null,
          leave_type: null,
          start_date: '',
          end_date: '',
          reason: ''
        }, approvalLine);
      }
      onClose();
      // Reset form
      setDocType('기안서');
      setTitle('');
      setContent('');
      setAmount('');
      setFileAttachmentUrl('');
      setLeaveType('ANNUAL_DAY');
      setStartDate('');
      setEndDate('');
      setReason('');
      setLeaveHours('1');
    } catch (err) {
      toast.error("결재 기안 제출에 실패했습니다.");
    } finally {
      setProcessing(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 animate-in fade-in">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-lg border border-gray-200 dark:border-neutral-800 overflow-hidden flex flex-col">
        <div className="flex items-center justify-between p-5 border-b dark:border-neutral-850">
          <h2 className="font-extrabold text-lg text-gray-900 dark:text-white flex items-center gap-2">
            {t('📝 신규 전자결재 기안 등록')}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 flex-1 overflow-y-auto custom-scrollbar space-y-4 max-h-[75vh]">
          {/* 기안 종류 선택 */}
          <div>
            <label className="text-xs text-gray-400 font-bold block mb-1">{t('결재 문서 양식 *')}</label>
            <select
              value={docType}
              onChange={e => setDocType(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900 text-gray-800 dark:text-white"
            >
              {DOC_TYPES.map(doc => (
                <option key={doc} value={doc}>{t(doc)}</option>
              ))}
            </select>
          </div>

          {/* 다중 결재선 지정 UI */}
          <div className="border border-indigo-100 dark:border-indigo-900/30 rounded-2xl p-4 bg-indigo-50/50 dark:bg-indigo-900/10">
            <label className="block text-xs font-bold text-indigo-700 dark:text-indigo-400 mb-2">{t('다중 결재선 지정 (직급순 자동 정렬)')}</label>
            <div className="flex gap-2 flex-wrap items-center mb-3">
              {selectedApproverIds.map((uid, index) => {
                const s = availableStaff.find(x => x.id === uid);
                return (
                  <div key={uid} className="flex items-center gap-1.5 bg-indigo-100 dark:bg-indigo-800 text-indigo-800 dark:text-indigo-200 px-3 py-1.5 rounded-full text-xs font-bold border border-indigo-200 dark:border-indigo-700">
                    <span className="opacity-50 text-[10px]">{index + 1}{t('차')}</span>
                    {s?.user_name} {s?.rank}
                    <button type="button" onClick={() => setSelectedApproverIds(prev => prev.filter(id => id !== uid))} className="hover:text-red-500 ml-1"><X className="w-3 h-3"/></button>
                  </div>
                );
              })}
              {selectedApproverIds.length === 0 && (
                availableStaff.length > 0 ? (
                  <span className="text-xs text-red-500 font-bold">{t('결재자를 1명 이상 추가해주세요.')}</span>
                ) : (
                  <span className="text-xs text-amber-600 dark:text-amber-400 font-bold">{t('💡 지정할 동료가 없는 1인 기업은 대표님 단독 승인으로 처리됩니다.')}</span>
                )
              )}
            </div>
            <select value="" onChange={e => handleApproverSelect(e.target.value)} className="w-full p-2 rounded-xl border border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs font-bold text-gray-700 dark:text-gray-300">
              <option value="">{t('+ 결재자 추가 (동일 지점 상급자 / 본사 임원)')}</option>
              {availableStaff.filter(s => !selectedApproverIds.includes(s.id)).map(s => (
                <option key={s.id} value={s.id}>{s.branch !== appUser?.branch ? `[${s.branch}] ` : ''}{s.user_name} {s.rank}</option>
              ))}
            </select>
          </div>

          {/* 휴가신청서 전용 입력 폼 */}
          {docType === '휴가신청서' ? (
            <div className="space-y-4 border-t dark:border-neutral-800 pt-4 animate-in slide-in-from-top-2">
              <div>
                <label className="text-xs text-gray-400 font-bold block mb-1">{t('휴가 종류 및 분류 *')}</label>
                <select
                  value={leaveType}
                  onChange={e => setLeaveType(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900 text-gray-800 dark:text-white"
                >
                  {LEAVE_TYPES.map(l => (
                    <option key={l.id} value={l.id}>{l.label}</option>
                  ))}
                </select>
              </div>

              {/* 시간 단위 연차 시 사용시간 선택기 노출 */}
              {leaveType === 'ANNUAL_HOUR' && (
                <div className="animate-in slide-in-from-top-1">
                  <label className="text-xs text-indigo-650 dark:text-indigo-400 font-bold block mb-1">
                    {t('⏱️ 연차 사용 시간 (시간 단위)')}</label>
                  <select
                    value={leaveHours}
                    onChange={e => setLeaveHours(e.target.value)}
                    className="w-full px-3 py-2 border border-indigo-300 dark:border-indigo-800 rounded-lg text-sm bg-white dark:bg-neutral-900 text-indigo-600 dark:text-indigo-400 font-black"
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8].map(h => (
                      <option key={h} value={h}>{h}{t('시간 사용')}</option>
                    ))}
                  </select>
                </div>
              )}

              {/* 시작일 및 종료일 */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-gray-400 font-bold block mb-1">{t('시작일 *')}</label>
                  <input
                    required
                    type="date"
                    value={startDate}
                    onChange={e => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white"
                  />
                </div>
                {leaveType !== 'ANNUAL_HOUR' && (
                  <div>
                    <label className="text-xs text-gray-400 font-bold block mb-1">{t('종료일')}</label>
                    <input
                      type="date"
                      value={endDate}
                      onChange={e => setEndDate(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white"
                    />
                  </div>
                )}
              </div>

              {/* 사유 */}
              <div>
                <label className="text-xs text-gray-400 font-bold block mb-1">{t('휴가 사유')}</label>
                <textarea
                  value={reason}
                  onChange={e => setReason(e.target.value)}
                  placeholder={t('예: 개인 사정 및 가사로 인한 휴가 사용')}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-xs bg-transparent text-gray-800 dark:text-white focus:outline-none min-h-16"
                />
              </div>
            </div>
          ) : (
            // 일반 기안서 양식 입력 폼
            <div className="space-y-4 border-t dark:border-neutral-800 pt-4 animate-in slide-in-from-top-2">
              <div>
                <label className="text-xs text-gray-400 font-bold block mb-1">{t('기안 제목 *')}</label>
                <input
                  required
                  type="text"
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  placeholder={t('예: 비품 구입에 따른 지출 청구')}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs text-gray-400 font-bold block mb-1">{t('청구 금액 (선택 - 숫자만 기입)')}</label>
                <input
                  type="number"
                  value={amount}
                  onChange={e => setAmount(e.target.value)}
                  placeholder={t('예: 350000')}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white focus:outline-none"
                />
              </div>

              {/* 금액 기반 자동 전결선 적용 옵션 */}
              <div className="p-3 bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800/40 rounded-xl flex items-center gap-2">
                <input
                  type="checkbox"
                  id="isEnterpriseAuto"
                  checked={isEnterpriseAuto}
                  onChange={e => setIsEnterpriseAuto(e.target.checked)}
                  className="w-4 h-4 text-purple-600 rounded focus:ring-purple-500"
                />
                <label htmlFor="isEnterpriseAuto" className="text-xs font-bold text-purple-900 dark:text-purple-300 cursor-pointer">
                  {t('금액 기반 엔터프라이즈 자동 전결선(팀장~대표이사) 적용')}
                </label>
              </div>

              <div>
                <label className="text-xs text-gray-400 font-bold block mb-1">{t('기안 상세 내용')}</label>
                <textarea
                  value={content}
                  onChange={e => setContent(e.target.value)}
                  placeholder={t('결재권자가 파악할 수 있도록 구체적인 용도 및 비즈니스 의도를 기재해 주세요.')}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-xs bg-transparent text-gray-800 dark:text-white focus:outline-none min-h-24"
                />
              </div>

              {/* R2 파일 첨부 컴포넌트 */}
              <div className="pt-1">
                <label className="text-xs text-gray-400 font-bold block mb-1.5">{t('증빙 서류/영수증 첨부 (Cloudflare R2)')}</label>
                <R2Uploader
                  onUploadSuccess={(publicUrl) => {
                    setFileAttachmentUrl(publicUrl);
                    toast.success(t('증빙 파일이 성공적으로 업로드되었습니다.'));
                  }}
                />
                {fileAttachmentUrl && (
                  <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold mt-1.5 truncate">
                    ✓ {t('첨부 완료')}: {fileAttachmentUrl}
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="flex gap-3 pt-2 pb-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm font-bold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-neutral-800 transition"
            >
              {t('취소')}</button>
            <button
              type="submit"
              disabled={processing}
              className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold shadow-md shadow-indigo-500/20 transition flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              {processing ? "기안 제출 중..." : "결재 기안"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
