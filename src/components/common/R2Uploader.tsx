"use client";

import React, { useState, useEffect, useRef } from 'react';
import { UploadCloud, CheckCircle2, AlertCircle } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

interface R2UploaderProps {
  onUploadSuccess: (publicUrl: string) => void;
}

export default function R2Uploader({ onUploadSuccess }: R2UploaderProps) {
  const { t } = useLanguage();
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      setError(t('파일 크기는 5MB 이하만 가능합니다.'));
      return;
    }

    setError(null);
    setUploading(true);
    setProgress(20);

    abortControllerRef.current = new AbortController();

    try {
      const res = await fetch('/api/assets/upload-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: file.name, fileType: file.type }),
        signal: abortControllerRef.current.signal,
      });

      if (!res.ok) throw new Error(t('업로드 URL 발급 실패'));
      const { uploadUrl, key } = await res.json();
      setProgress(60);

      const putRes = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        body: file,
        signal: abortControllerRef.current.signal,
      });

      if (!putRes.ok) throw new Error(t('Cloudflare R2 전송 실패'));
      setProgress(100);

      const cdnDomain = process.env.NEXT_PUBLIC_R2_PUBLIC_URL || 'https://assets.cobil.kr';
      const finalUrl = `${cdnDomain}/${key}`;
      onUploadSuccess(finalUrl);
    } catch (err: any) {
      if (err.name !== 'AbortError') {
        setError(err.message || t('업로드 중 오류 발생'));
      }
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-2 text-xs">
      <label className="flex items-center gap-2 p-3 bg-neutral-900 border border-white/10 rounded-xl cursor-pointer hover:border-blue-500 transition-colors">
        <UploadCloud className="w-4 h-4 text-blue-400" />
        <span className="text-neutral-300 font-bold">{uploading ? `${t('업로드 중')}... ${progress}%` : t('영수증/자재 첨부 (R2 Direct)')}</span>
        <input type="file" onChange={handleFileChange} disabled={uploading} className="hidden" accept="image/*,application/pdf" />
      </label>
      {error && <div className="text-red-400 font-bold text-[11px] flex items-center gap-1"><AlertCircle className="w-3.5 h-3.5" />{error}</div>}
    </div>
  );
}
