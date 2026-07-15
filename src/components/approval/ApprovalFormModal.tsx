"use client";

import React, { useState, useEffect } from 'react';
import { X, Send } from 'lucide-react';
import { toast } from 'sonner';

interface ApprovalFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: any) => Promise<void>;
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
  const [docType, setDocType] = useState('기안서');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [amount, setAmount] = useState('');
  const [approverName, setApproverName] = useState('대표');
  const [leaveType, setLeaveType] = useState('ANNUAL_DAY');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const [leaveHours, setLeaveHours] = useState('1'); // 시간 연차일 때 기본 1시간

  const [processing, setProcessing] = useState(false);

  // 1. 휴가신청서 선택 시 자동 제목 세팅
  useEffect(() => {
    if (docType === '휴가신청서') {
      const selectedLeaveLabel = LEAVE_TYPES.find(l => l.id === leaveType)?.label || '';
      setTitle(`${appUser?.user_name || '기안자'} 휴가 신청 (${selectedLeaveLabel})`);
    } else {
      setTitle('');
    }
  }, [docType, leaveType, appUser]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setProcessing(true);

    try {
      if (docType === '휴가신청서') {
        if (!startDate) {
          toast.error("휴가 시작일을 입력해주세요.");
          return;
        }
        
        const isAnnualHour = leaveType === 'ANNUAL_HOUR';
        const finalHours = isAnnualHour ? Number(leaveHours || 1) : (leaveType.startsWith('HALF') ? 4 : 8);
        const selectedLeaveLabel = LEAVE_TYPES.find(l => l.id === leaveType)?.label || '';
        
        await onSubmit({
          doc_type: '휴가신청서',
          leave_type: selectedLeaveLabel,
          start_date: startDate,
          end_date: isAnnualHour ? startDate : (endDate || startDate),
          reason: reason || '',
          leave_hours: finalHours,
          // 휴가신청서도 결재 라인에 연계
          title: `${appUser?.user_name || '기안자'} 휴가 신청 (${selectedLeaveLabel})`,
          content: `유형: ${selectedLeaveLabel}\n기간: ${startDate} ~ ${isAnnualHour ? startDate : (endDate || startDate)}\n사용 시간: ${finalHours}시간\n사유: ${reason}`,
          approver_name: approverName || '대표',
          amount: null
        });
      } else {
        if (!title.trim() || !approverName.trim()) {
          toast.error("제목과 결재자 이름을 지정해주세요.");
          return;
        }
        await onSubmit({
          doc_type: docType,
          title,
          content,
          amount: amount ? Number(amount) : null,
          approver_name: approverName,
          leave_type: null,
          start_date: '',
          end_date: '',
          reason: ''
        });
      }
      onClose();
      // Reset form
      setDocType('기안서');
      setTitle('');
      setContent('');
      setAmount('');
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 animate-in fade-in">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-lg border border-gray-200 dark:border-neutral-800 overflow-hidden">
        <div className="flex items-center justify-between p-5 border-b dark:border-neutral-850">
          <h2 className="font-extrabold text-lg text-gray-900 dark:text-white flex items-center gap-2">
            📝 신규 전자결재 기안 등록
          </h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[75vh] overflow-y-auto custom-scrollbar">
          {/* 기안 종류 선택 */}
          <div>
            <label className="text-xs text-gray-400 font-bold block mb-1">결재 문서 양식 *</label>
            <select
              value={docType}
              onChange={e => setDocType(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900 text-gray-800 dark:text-white"
            >
              {DOC_TYPES.map(t => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>

          {/* 결재선 지정 */}
          <div>
            <label className="text-xs text-gray-400 font-bold block mb-1">최종 결재권자명 *</label>
            <input
              required
              type="text"
              value={approverName}
              onChange={e => setApproverName(e.target.value)}
              placeholder="예: 대표 (또는 지점장)"
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white focus:outline-none"
            />
          </div>

          {/* 휴가신청서 전용 입력 폼 */}
          {docType === '휴가신청서' ? (
            <div className="space-y-4 border-t dark:border-neutral-800 pt-4 animate-in slide-in-from-top-2">
              <div>
                <label className="text-xs text-gray-400 font-bold block mb-1">휴가 종류 및 분류 *</label>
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
                    ⏱️ 연차 사용 시간 (시간 단위)
                  </label>
                  <select
                    value={leaveHours}
                    onChange={e => setLeaveHours(e.target.value)}
                    className="w-full px-3 py-2 border border-indigo-300 dark:border-indigo-800 rounded-lg text-sm bg-white dark:bg-neutral-900 text-indigo-600 dark:text-indigo-400 font-black"
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8].map(h => (
                      <option key={h} value={h}>{h}시간 사용</option>
                    ))}
                  </select>
                </div>
              )}

              {/* 시작일 및 종료일 */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-gray-400 font-bold block mb-1">시작일 *</label>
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
                    <label className="text-xs text-gray-400 font-bold block mb-1">종료일</label>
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
                <label className="text-xs text-gray-400 font-bold block mb-1">휴가 사유</label>
                <textarea
                  value={reason}
                  onChange={e => setReason(e.target.value)}
                  placeholder="예: 개인 사정 및 가사로 인한 휴가 사용"
                  className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-xs bg-transparent text-gray-800 dark:text-white focus:outline-none min-h-16"
                />
              </div>
            </div>
          ) : (
            // 일반 기안서 양식 입력 폼
            <div className="space-y-4 border-t dark:border-neutral-800 pt-4 animate-in slide-in-from-top-2">
              <div>
                <label className="text-xs text-gray-400 font-bold block mb-1">기안 제목 *</label>
                <input
                  required
                  type="text"
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  placeholder="예: 비품 구입에 따른 지출 청구"
                  className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs text-gray-400 font-bold block mb-1">청구 금액 (선택 - 숫자만 기입)</label>
                <input
                  type="number"
                  value={amount}
                  onChange={e => setAmount(e.target.value)}
                  placeholder="예: 350000"
                  className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs text-gray-400 font-bold block mb-1">기안 상세 내용</label>
                <textarea
                  value={content}
                  onChange={e => setContent(e.target.value)}
                  placeholder="결재권자가 파악할 수 있도록 구체적인 용도 및 비즈니스 의도를 기재해 주세요."
                  className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-xs bg-transparent text-gray-800 dark:text-white focus:outline-none min-h-28"
                />
              </div>
            </div>
          )}

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm font-bold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-neutral-800 transition"
            >
              취소
            </button>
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
