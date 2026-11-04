'use client';

import React, { useEffect, useState } from 'react';
import { PrivacyRequest } from '@/lib/privacy';
import { toast } from 'sonner';

interface Props {
  request: PrivacyRequest | null;
  onClose: () => void;
  getToken: () => Promise<string | undefined>;
}

interface CertificateData {
  certificate_no: string;
  company_code: string;
  company_name: string;
  business_number: string;
  subject_ref: string;
  request_type: string;
  received_at: string;
  completed_at: string;
  destruction_method: string;
  issuer: string;
  issued_at: string;
}

export default function DestructionCertificateModal({ request, onClose, getToken }: Props) {
  const [cert, setCert] = useState<CertificateData | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!request) return;
    let isMounted = true;
    const fetchCert = async () => {
      try {
        setLoading(true);
        const token = await getToken();
        const res = await fetch(`/api/admin/privacy-requests/${request.id}/destruction-certificate`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          toast.error(err.error || '확인서 발급에 실패했습니다.');
          onClose();
          return;
        }
        const data = await res.json();
        if (isMounted) setCert(data.certificate);
      } catch {
        toast.error('확인서 조회 중 오류가 발생했습니다.');
        onClose();
      } finally {
        if (isMounted) setLoading(false);
      }
    };
    fetchCert();
    return () => { isMounted = false; };
  }, [request, getToken, onClose]);

  if (!request) return null;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-xl rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-2xl overflow-hidden flex flex-col">
        <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between no-print">
          <h2 className="text-lg font-bold">개인정보 파기 확인서 발급</h2>
          <button onClick={onClose} className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200">✕</button>
        </div>

        <div className="p-8 overflow-y-auto print:p-0">
          {loading || !cert ? (
            <div className="py-12 text-center text-sm text-neutral-500">확인서를 생성하고 있습니다...</div>
          ) : (
            <div id="destruction-certificate-print" className="border-4 border-double border-neutral-800 dark:border-neutral-200 p-8 text-neutral-900 dark:text-neutral-100 bg-white dark:bg-neutral-900">
              <div className="text-center mb-8">
                <h1 className="text-2xl font-serif font-bold tracking-widest mb-2">개인정보 파기 확인서</h1>
                <p className="text-xs font-mono text-neutral-500">발급번호: {cert.certificate_no}</p>
              </div>

              <div className="space-y-4 text-xs leading-relaxed mb-8">
                <div className="flex border-b border-neutral-200 dark:border-neutral-700 pb-2">
                  <span className="w-28 font-semibold text-neutral-600 dark:text-neutral-400">위탁자 (고객사)</span>
                  <span className="flex-1 font-medium">{cert.company_name} ({cert.company_code})</span>
                </div>
                <div className="flex border-b border-neutral-200 dark:border-neutral-700 pb-2">
                  <span className="w-28 font-semibold text-neutral-600 dark:text-neutral-400">사업자등록번호</span>
                  <span className="flex-1 font-mono">{cert.business_number}</span>
                </div>
                <div className="flex border-b border-neutral-200 dark:border-neutral-700 pb-2">
                  <span className="w-28 font-semibold text-neutral-600 dark:text-neutral-400">정보주체 식별자</span>
                  <span className="flex-1 font-mono">{cert.subject_ref}</span>
                </div>
                <div className="flex border-b border-neutral-200 dark:border-neutral-700 pb-2">
                  <span className="w-28 font-semibold text-neutral-600 dark:text-neutral-400">요구 접수일시</span>
                  <span className="flex-1">
                    {new Date(cert.received_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}
                  </span>
                </div>
                <div className="flex border-b border-neutral-200 dark:border-neutral-700 pb-2">
                  <span className="w-28 font-semibold text-neutral-600 dark:text-neutral-400">파기 완료일시</span>
                  <span className="flex-1">
                    {new Date(cert.completed_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}
                  </span>
                </div>
                <div className="flex border-b border-neutral-200 dark:border-neutral-700 pb-2">
                  <span className="w-28 font-semibold text-neutral-600 dark:text-neutral-400">파기 방법</span>
                  <span className="flex-1">{cert.destruction_method}</span>
                </div>
              </div>

              <p className="text-xs text-center text-neutral-700 dark:text-neutral-300 leading-relaxed mb-8">
                개인정보 처리위탁 약정 제10조 및 개인정보 보호법 제21조에 의거하여<br />
                위 정보주체의 개인정보가 안전하게 파기되었음을 확인합니다.
              </p>

              <div className="text-center space-y-1">
                <div className="text-xs text-neutral-500">
                  {new Date(cert.issued_at).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric' })}
                </div>
                <div className="text-sm font-bold tracking-wider">{cert.issuer} [인]</div>
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-4 bg-neutral-50 dark:bg-neutral-800/50 border-t border-neutral-200 dark:border-neutral-800 flex justify-end gap-2 no-print">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold rounded-lg border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            닫기
          </button>
          <button
            onClick={handlePrint}
            disabled={!cert}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 hover:opacity-90 disabled:opacity-50"
          >
            인쇄 / PDF 저장
          </button>
        </div>
      </div>
    </div>
  );
}
