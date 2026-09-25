"use client";

import React, { useState } from 'react';
import { useEducationCompliances } from '@/hooks/useEducationCompliances';
import { useLanguage } from '@/contexts/LanguageContext';
import { ShieldAlert, BookOpen, UploadCloud, Clock, CheckCircle2 } from 'lucide-react';

export default function EducationComplianceWidget() {
  const { t } = useLanguage();
  // Mock data for employees and count
  const mockEmployees = [
    { id: '1', name: '홍길동', duty_assignment_date: new Date().toISOString().slice(0, 10), safety_training_completed: false }
  ];
  const { requiredCourses, safetyAlerts, records, stats, validateOcrCertificate, isSubmitting, error } = useEducationCompliances(50, mockEmployees);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    try {
      const success = await validateOcrCertificate(e.target.files[0]);
      if (success) setUploadStatus(t('수료증이 성공적으로 제출되어 인사 담당자 확인 대기(PENDING_REVIEW) 상태로 등록되었습니다.'));
    } catch (err: any) {
      setUploadStatus(err.message);
    }
  };

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-sm space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-rose-50 dark:bg-rose-900/30 text-rose-600 rounded-xl">
            <BookOpen className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-neutral-900 dark:text-white">{t('법정의무교육 & 안전보건 이수 현황')}</h2>
            <p className="text-xs text-neutral-500 mt-1">{t('정기 법정의무교육 준수 및 외부 수료증 검증 대기')}</p>
          </div>
        </div>

        {/* 이수 현황 및 확인 대기 뱃지 */}
        <div className="flex items-center gap-2 text-xs">
          <span className="px-3 py-1 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 rounded-full font-bold flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            {t('확인 대기')}: {stats.pendingReviewCount}{t('건')}
          </span>
          <span className="px-3 py-1 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-full font-bold flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {t('완료')}: {stats.completedCount}{t('건')}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div>
          <h3 className="font-bold text-sm text-neutral-900 dark:text-white mb-3">{t('사업장 필수 법정의무교육 과정')}</h3>
          <ul className="space-y-2">
            {requiredCourses.map((course, i) => (
              <li key={i} className="p-3 bg-neutral-50 dark:bg-neutral-800 rounded-xl text-xs font-medium text-neutral-700 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700">
                {course}
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-4">
          {safetyAlerts.length > 0 && (
            <div className="p-4 bg-rose-50 dark:bg-rose-950 border border-rose-200 dark:border-rose-900 rounded-2xl text-rose-700 dark:text-rose-300">
              <h4 className="font-bold flex items-center gap-2 mb-2"><ShieldAlert className="w-4 h-4" /> {t('신입사원 안전보건교육 예외 경보')}</h4>
              {safetyAlerts.map((alert, i) => (
                <p key={i} className="text-xs mb-1 font-bold">{alert}</p>
              ))}
            </div>
          )}

          <div className="p-4 border border-dashed border-neutral-300 dark:border-neutral-700 rounded-2xl text-center">
            <UploadCloud className="w-8 h-8 mx-auto text-neutral-400 mb-2" />
            <p className="text-sm font-bold text-neutral-700 dark:text-neutral-300 mb-1">{t('외부 수료증 업로드 & 확인 접수')}</p>
            <p className="text-xs text-neutral-500 mb-4">{t('PDF 또는 이미지(2MB 이하) 업로드 시 서버 해시 계산 후 인사 담당자 검토 대기열에 등록됩니다.')}</p>
            <input type="file" onChange={handleUpload} className="hidden" id="ocr-upload" accept="image/*,.pdf" />
            <label htmlFor="ocr-upload" className="inline-block px-4 py-2 bg-blue-600 text-white font-bold text-xs rounded-xl cursor-pointer hover:bg-blue-700 transition">
              {isSubmitting ? t('접수 중...') : t('수료증 파일 선택')}
            </label>
            {uploadStatus && <p className="text-xs mt-3 font-bold text-blue-600">{uploadStatus}</p>}
            {error && <p className="text-xs mt-3 font-bold text-red-600">{error}</p>}
          </div>

          {records.length > 0 && (
            <div className="bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200 dark:border-neutral-700 rounded-2xl p-3 text-xs space-y-2">
              <div className="font-bold text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-amber-500" />
                {t('최근 교육 접수 및 이수 목록')}
              </div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                {records.slice(0, 5).map((rec) => (
                  <div key={rec.id} className="p-2 bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 rounded-xl flex items-center justify-between text-[11px]">
                    <span className="font-medium text-neutral-800 dark:text-neutral-200">
                      {rec.ocr_parsed_data?.course_name || (rec.type === 'NEW_HIRE_EDUCATION' ? '채용 시 안전보건교육 예약' : '외부 교육 수료증')}
                    </span>
                    <span className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                      rec.status === 'PENDING_REVIEW' ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' :
                      rec.status === 'COMPLETED' || rec.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' :
                      'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300'
                    }`}>
                      {rec.status === 'PENDING_REVIEW' ? t('확인 대기') : rec.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
