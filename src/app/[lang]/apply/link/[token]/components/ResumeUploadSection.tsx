'use client';

import React from 'react';
import { Upload, FileText, X } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';

interface ResumeUploadSectionProps {
  resumeFile: File | null;
  isDragging: boolean;
  fileInputRef: React.RefObject<HTMLInputElement>;
  setIsDragging: (val: boolean) => void;
  setResumeFile: (file: File | null) => void;
}

export function ResumeUploadSection({
  resumeFile,
  isDragging,
  fileInputRef,
  setIsDragging,
  setResumeFile
}: ResumeUploadSectionProps) {
  const { t } = useLanguage();
  return (
    <div>
      <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">이력서 첨부 (PDF) *</label>
      
      {!resumeFile ? (
        <div 
          className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors ${
            isDragging 
              ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/20' 
              : 'border-gray-300 dark:border-neutral-700 bg-gray-50 dark:bg-neutral-900/50 hover:bg-gray-100 dark:hover:bg-neutral-900'
          }`}
          onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (e.dataTransfer.files && e.dataTransfer.files[0]) {
              const file = e.dataTransfer.files[0];
              if (file.type === 'application/pdf' || file.name.endsWith('.pdf')) {
                setResumeFile(file);
              } else {
                toast.error(t('PDF 파일만 업로드 가능합니다.'));
              }
            }
          }}
        >
          <input 
            type="file" 
            name="resume_dummy" 
            accept=".pdf" 
            className="hidden" 
            id="resume-upload" 
            ref={fileInputRef}
            onChange={(e) => {
              if (e.target.files && e.target.files[0]) {
                setResumeFile(e.target.files[0]);
              }
            }}
          />
          <label htmlFor="resume-upload" className="cursor-pointer flex flex-col items-center w-full h-full">
            <Upload className={`w-8 h-8 mb-2 ${isDragging ? 'text-indigo-500' : 'text-gray-400'}`} />
            <span className={`text-sm font-semibold ${isDragging ? 'text-indigo-600' : 'text-gray-600 dark:text-gray-400'}`}>
              {isDragging ? '여기에 파일을 놓으세요' : '클릭하거나 파일을 드래그하여 업로드하세요 (PDF)'}
            </span>
          </label>
        </div>
      ) : (
        <div className="border border-gray-200 dark:border-neutral-700 rounded-xl p-4 flex items-center justify-between bg-white dark:bg-neutral-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded-lg flex items-center justify-center">
              <FileText className="w-5 h-5" />
            </div>
            <div className="overflow-hidden">
              <p className="text-sm font-bold text-gray-900 dark:text-white truncate max-w-[200px] sm:max-w-[300px]">{resumeFile.name}</p>
              <p className="text-xs text-gray-500">{(resumeFile.size / 1024 / 1024).toFixed(2)} MB</p>
            </div>
          </div>
          <button 
            type="button" 
            onClick={() => setResumeFile(null)}
            className="p-2 text-gray-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/20 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      )}
    </div>
  );
}
