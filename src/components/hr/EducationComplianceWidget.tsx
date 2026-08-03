"use client";
import React, { useState } from 'react';
import { useEducationCompliances } from '@/hooks/useEducationCompliances';
import { useLanguage } from '@/contexts/LanguageContext';
import { ShieldAlert, BookOpen, UploadCloud } from 'lucide-react';

export default function EducationComplianceWidget() {
  const { t } = useLanguage();
  // Mock data for employees and count
  const mockEmployees = [
    { id: '1', name: '홍길동', duty_assignment_date: new Date().toISOString().slice(0, 10), safety_training_completed: false }
  ];
  const { requiredCourses, safetyAlerts, validateOcrCertificate, isSubmitting, error } = useEducationCompliances(50, mockEmployees);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    try {
      const success = await validateOcrCertificate(e.target.files[0]);
      if (success) setUploadStatus(t('widget.hr.ocrSuccess'));
    } catch (err: any) {
      setUploadStatus(err.message);
    }
  };

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-sm">
      <div className="flex items-center gap-3 mb-6">
        <div className="p-3 bg-rose-50 dark:bg-rose-900/30 text-rose-600 rounded-xl">
          <BookOpen className="w-6 h-6" />
        </div>
        <div>
          <h2 className="text-xl font-extrabold text-neutral-900 dark:text-white">{t('widget.hr.compTitle')}</h2>
          <p className="text-xs text-neutral-500 mt-1">{t('widget.hr.compDesc')}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div>
          <h3 className="font-bold text-sm text-neutral-900 dark:text-white mb-3">{t('widget.hr.requiredCourses')}</h3>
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
              <h4 className="font-bold flex items-center gap-2 mb-2"><ShieldAlert className="w-4 h-4" /> {t('widget.hr.safetyAlerts')}</h4>
              {safetyAlerts.map((alert, i) => (
                <p key={i} className="text-xs mb-1 font-bold">{alert}</p>
              ))}
            </div>
          )}

          <div className="p-4 border border-dashed border-neutral-300 dark:border-neutral-700 rounded-2xl text-center">
            <UploadCloud className="w-8 h-8 mx-auto text-neutral-400 mb-2" />
            <p className="text-sm font-bold text-neutral-700 dark:text-neutral-300 mb-1">{t('widget.hr.uploadCert')}</p>
            <p className="text-xs text-neutral-500 mb-4">{t('widget.hr.uploadDesc')}</p>
            <input type="file" onChange={handleUpload} className="hidden" id="ocr-upload" accept="image/*,.pdf" />
            <label htmlFor="ocr-upload" className="inline-block px-4 py-2 bg-blue-600 text-white font-bold text-xs rounded-xl cursor-pointer hover:bg-blue-700 transition">
              {isSubmitting ? t('widget.hr.uploading') : t('widget.hr.uploadBtn')}
            </label>
            {uploadStatus && <p className="text-xs mt-3 font-bold text-blue-600">{uploadStatus}</p>}
            {error && <p className="text-xs mt-3 font-bold text-red-600">{error}</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
