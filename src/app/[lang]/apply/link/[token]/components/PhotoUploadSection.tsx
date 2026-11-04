'use client';

import React from 'react';
import { Upload, X } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';

interface PhotoUploadSectionProps {
  photoFile: File | null;
  photoPreview: string | null;
  isPhotoDragging: boolean;
  setIsPhotoDragging: (val: boolean) => void;
  setPhotoFile: (file: File | null) => void;
  setPhotoPreview: (preview: string | null) => void;
}

export function PhotoUploadSection({
  photoFile,
  photoPreview,
  isPhotoDragging,
  setIsPhotoDragging,
  setPhotoFile,
  setPhotoPreview
}: PhotoUploadSectionProps) {
  const { t } = useLanguage();
  return (
    <div>
      <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">증명사진 (선택)</label>
      
      {!photoFile && !photoPreview ? (
        <div 
          className={`border-2 border-dashed rounded-xl p-6 text-center transition-colors ${
            isPhotoDragging 
              ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/20' 
              : 'border-gray-300 dark:border-neutral-700 bg-gray-50 dark:bg-neutral-900/50 hover:bg-gray-100 dark:hover:bg-neutral-900'
          }`}
          onDragOver={(e) => { e.preventDefault(); setIsPhotoDragging(true); }}
          onDragLeave={() => setIsPhotoDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsPhotoDragging(false);
            if (e.dataTransfer.files && e.dataTransfer.files[0]) {
              const file = e.dataTransfer.files[0];
              if (file.type.startsWith('image/')) {
                setPhotoFile(file);
                setPhotoPreview(URL.createObjectURL(file));
              } else {
                toast.error(t('이미지 파일(JPG, PNG 등)만 업로드 가능합니다.'));
              }
            }
          }}
        >
          <div className="flex flex-col items-center gap-2">
            <div className="w-12 h-12 bg-white dark:bg-neutral-800 rounded-full flex items-center justify-center shadow-sm border border-gray-200 dark:border-neutral-700">
              <Upload className="w-5 h-5 text-indigo-500" />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-900 dark:text-white">사진 파일을 드래그하여 놓거나 클릭하여 업로드</p>
              <p className="text-xs text-gray-500 mt-1">JPG, PNG 등 이미지 형식 지원 (최대 10MB)</p>
            </div>
            <button 
              type="button"
              onClick={() => {
                const input = document.createElement('input');
                input.type = 'file';
                input.accept = 'image/*';
                input.onchange = (e: any) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setPhotoFile(file);
                    setPhotoPreview(URL.createObjectURL(file));
                  }
                };
                input.click();
              }}
              className="mt-2 text-sm text-indigo-600 dark:text-indigo-400 font-medium hover:underline"
            >
              PC에서 사진 선택
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-700 rounded-xl p-4 shadow-sm">
          {photoPreview && (
            <img src={photoPreview} alt="증명사진 미리보기" className="w-16 h-20 object-cover rounded border border-gray-200 dark:border-neutral-700" />
          )}
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-gray-900 dark:text-white truncate">{photoFile?.name}</p>
            <p className="text-xs text-gray-500 mt-1">{(photoFile?.size ? photoFile.size / 1024 / 1024 : 0).toFixed(2)} MB</p>
          </div>
          <button 
            type="button" 
            onClick={() => {
              setPhotoFile(null);
              setPhotoPreview(null);
            }}
            className="p-2 text-gray-400 hover:text-red-500 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      )}
    </div>
  );
}
