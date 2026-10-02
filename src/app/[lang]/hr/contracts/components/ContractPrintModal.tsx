'use client';

import React, { useRef, useState } from 'react';
import { Printer, Download, X, FileCheck } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { EmploymentContract } from '@/hooks/hr/useEmploymentContracts';
import { exportElementToPdf } from '@/lib/pdf/exportElementToPdf';
import ModalPortal from '@/components/common/ModalPortal';
import { toast } from 'sonner';

interface ContractPrintModalProps {
  contract: EmploymentContract;
  onClose: () => void;
}

export default function ContractPrintModal({ contract, onClose }: ContractPrintModalProps) {
  const { t, formatCurrency } = useLanguage();
  const printRef = useRef<HTMLDivElement>(null);
  const [downloading, setDownloading] = useState(false);

  const handleDownloadPdf = async () => {
    if (!printRef.current) return;
    setDownloading(true);
    try {
      const fileName = `근로계약서_${contract.employee_name || '사원'}_${contract.start_date || '계약'}`;
      await exportElementToPdf(printRef.current, fileName);
      toast.success(t('PDF 저장이 완료되었습니다.'));
    } catch (e: any) {
      console.error(e);
      toast.error(t('PDF 생성 중 오류가 발생했습니다.'));
    } finally {
      setDownloading(false);
    }
  };

  const handleWindowPrint = () => {
    window.print();
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
        <div
          className={`
            w-full max-w-2xl bg-white dark:bg-[#121318] text-neutral-900 dark:text-white
            rounded-3xl border border-neutral-200 dark:border-white/10 p-6 space-y-4
            text-xs shadow-2xl flex flex-col max-h-[90vh]
          `}
        >
          {/* 모달 헤더 액션 바 */}
          <div className="flex items-center justify-between pb-3 border-b border-neutral-100 dark:border-neutral-800">
            <div className="flex items-center gap-2">
              <FileCheck className="w-5 h-5 text-blue-500" />
              <h3 className="font-bold text-sm">{t('근로계약서 미리보기 및 인쇄')}</h3>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleWindowPrint}
                className={`
                  px-3 py-1.5 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800
                  dark:hover:bg-neutral-700 font-bold rounded-xl flex items-center gap-1.5 transition
                `}
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{t('인쇄')}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={downloading}
                className={`
                  px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-bold
                  rounded-xl flex items-center gap-1.5 transition shadow-sm disabled:opacity-50
                `}
              >
                <Download className="w-3.5 h-3.5" />
                <span>{downloading ? t('저장 중...') : t('PDF 다운로드')}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 rounded-lg transition"
                aria-label={t('닫기')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* 표준 근로계약서 출력 양식 본문 */}
          <div className="overflow-y-auto flex-1 pr-1">
            <div
              ref={printRef}
              data-pdf-expand="true"
              className="doc-print p-8 bg-white text-neutral-900 border border-neutral-200 rounded-2xl space-y-6 shadow-xs"
            >
              <div className="text-center space-y-1">
                <h1 className="text-xl font-extrabold tracking-wide">{t('표준 근로계약서')}</h1>
                <p className="text-[11px] text-neutral-500">{t('(근로기준법 제17조에 따른 필수 명시 사항)')}</p>
              </div>

              <div className="text-xs leading-relaxed space-y-2 text-neutral-700">
                <p>
                  {t('사업주(이하 "회사"라 함)와 근로자(이하 "근로자"라 함)는 상호 신의성실의 원칙에 따라 다음과 같이 근로계약을 체결하고 이를 성실히 이행할 것을 확약한다.')}
                </p>
              </div>

              <table className="w-full border-collapse border border-neutral-300 text-xs">
                <tbody>
                  <tr className="border-b border-neutral-300">
                    <th className="w-28 p-2.5 bg-neutral-100 font-bold text-left border-r border-neutral-300">{t('근로자 성명')}</th>
                    <td className="p-2.5 font-bold">{contract.employee_name}</td>
                    <th className="w-28 p-2.5 bg-neutral-100 font-bold text-left border-r border-neutral-300">{t('고용 형태')}</th>
                    <td className="p-2.5 font-bold text-blue-600">{contract.contract_type}</td>
                  </tr>
                  <tr className="border-b border-neutral-300">
                    <th className="p-2.5 bg-neutral-100 font-bold text-left border-r border-neutral-300">{t('근로 계약 기간')}</th>
                    <td colSpan={3} className="p-2.5">
                      {contract.start_date} ~ {contract.end_date || t('기간의 정함이 없음 (무기계약)')}
                    </td>
                  </tr>
                  <tr className="border-b border-neutral-300">
                    <th className="p-2.5 bg-neutral-100 font-bold text-left border-r border-neutral-300">{t('담당 업무')}</th>
                    <td colSpan={3} className="p-2.5">{contract.duties || t('업무 일반 및 담당 직무 수행')}</td>
                  </tr>
                  <tr className="border-b border-neutral-300">
                    <th className="p-2.5 bg-neutral-100 font-bold text-left border-r border-neutral-300">{t('소정근로시간')}</th>
                    <td colSpan={3} className="p-2.5">
                      {t('주')} {contract.work_hours_per_week} {t('시간')}
                    </td>
                  </tr>
                  <tr className="border-b border-neutral-300">
                    <th className="p-2.5 bg-neutral-100 font-bold text-left border-r border-neutral-300">{t('임금 형태 및 금액')}</th>
                    <td colSpan={3} className="p-2.5 font-mono font-bold">
                      {contract.wage_type} {formatCurrency(contract.wage_amount)}
                    </td>
                  </tr>
                  <tr>
                    <th className="p-2.5 bg-neutral-100 font-bold text-left border-r border-neutral-300">{t('전자서명 감사이력')}</th>
                    <td colSpan={3} className="p-2.5 text-[11px] text-neutral-600">
                      <div>• {t('서명일시')}: {contract.signed_at || t('서명 완료')}</div>
                      <div>• {t('접속 IP')}: {contract.sign_ip || t('IP 기록됨')}</div>
                    </td>
                  </tr>
                </tbody>
              </table>

              <div className="pt-4 border-t border-neutral-200 text-center space-y-2">
                <p className="text-[11px] text-neutral-500">
                  {t('본 계약서는 전자서명법에 따라 공인된 전자서명을 통해 상호 교부 및 날인되었습니다.')}
                </p>
                <div className="text-sm font-bold flex justify-around pt-2">
                  <span>[ {t('회사 대표이사 날인')} ]</span>
                  <span>[ {t('근로자')} {contract.employee_name} ({t('전자서명 확인')}) ]</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
