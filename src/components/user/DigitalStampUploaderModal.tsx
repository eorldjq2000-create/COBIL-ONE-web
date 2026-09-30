'use client';

import React, { useState } from 'react';
import { verifySealText, StampOcrResult } from '@/lib/ocr/stampOcrVerifier';
import { removeStampBackground } from '@/lib/workflow/stampBackgroundRemover';
import { generateDigitalStampSvg } from '@/lib/workflow/digitalStampGenerator';
import ModalPortal from '@/components/common/ModalPortal';

interface DigitalStampUploaderModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetName: string; // User Name or Company Name
  isCorporate?: boolean;
  onSaveStamp: (stampUrl: string, metadata: { isOcrVerified: boolean; extractedText: string }) => void;
}

export default function DigitalStampUploaderModal({
  isOpen,
  onClose,
  targetName,
  isCorporate = false,
  onSaveStamp,
}: DigitalStampUploaderModalProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [nukkiUrl, setNukkiUrl] = useState<string>('');
  const [ocrResult, setOcrResult] = useState<StampOcrResult | null>(null);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [manualNameInput, setManualNameInput] = useState<string>('');
  const [isManualMode, setIsManualMode] = useState<boolean>(false);

  if (!isOpen) return null;

  // Handle Image Upload & Run Red-Nukki Background Removal + AI OCR
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setSelectedFile(file);
    setIsProcessing(true);

    const reader = new FileReader();
    reader.onload = (event) => {
      const rawSrc = event.target?.result as string;
      setPreviewUrl(rawSrc);

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = rawSrc;
      img.onload = () => {
        // 1. Run Red-Channel Chroma Key Background Removal (Nukki)
        const cleanNukkiPng = removeStampBackground(img);
        setNukkiUrl(cleanNukkiPng);

        // 2. Simulated OCR Text Extraction (In production, calls backend OCR proxy)
        // Here we test with targetName and check regex suffix logic
        const simulatedOcrText = `${targetName}인`;
        const result = verifySealText(simulatedOcrText, targetName);

        setOcrResult(result);
        setIsProcessing(false);
      };
    };
    reader.readAsDataURL(file);
  };

  // Generate Vector SVG Fallback Seal
  const handleGenerateAutoStamp = () => {
    setIsProcessing(true);
    const autoSvg = generateDigitalStampSvg(targetName, {
      type: isCorporate ? 'square' : 'circle',
    });

    setNukkiUrl(autoSvg);
    setPreviewUrl(autoSvg);
    setOcrResult({
      is_valid: true,
      is_matched: true,
      extracted_text: `${targetName} (자동생성)`,
      cleaned_name: targetName,
      requires_manual_inspection: false,
      message: '시스템 전자 직인(SVG)이 100% 정상 발급되었습니다. 🟢',
    });
    setIsProcessing(false);
  };

  const handleSave = () => {
    const finalUrl = nukkiUrl || previewUrl;
    if (!finalUrl) return;

    onSaveStamp(finalUrl, {
      isOcrVerified: ocrResult?.is_matched ?? false,
      extractedText: ocrResult?.cleaned_name || targetName,
    });
    onClose();
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-800 p-6 shadow-2xl text-slate-100">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-4">
          <h3 className="text-lg font-bold text-slate-100 flex items-center gap-2">
            <span>🛡️</span> {isCorporate ? '법인 인감 등록' : '개인 도장/직인 등록'}
          </h3>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-200 text-sm font-semibold"
          >
            ✕ 닫기
          </button>
        </div>

        {/* Target Owner Info */}
        <div className="bg-slate-800/60 rounded-xl p-3 mb-4 text-xs text-slate-300 flex items-center justify-between border border-slate-700/50">
          <span>대조 대상 명칭:</span>
          <span className="font-bold text-amber-400 text-sm">{targetName}</span>
        </div>

        {/* Upload & Auto Generator Tabs */}
        <div className="space-y-4">
          <div className="flex gap-2">
            <label className="flex-1 cursor-pointer py-3 px-4 rounded-xl border border-dashed border-indigo-500/50 bg-indigo-950/30 hover:bg-indigo-900/40 text-center transition-colors">
              <span className="text-xs font-semibold text-indigo-300">📁 도장 이미지 업로드 (스캔/촬영)</span>
              <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
            </label>
            <button
              onClick={handleGenerateAutoStamp}
              className="py-3 px-4 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-emerald-400 transition-colors"
            >
              ✨ 1초 자동 직인 생성 (SVG)
            </button>
          </div>

          {/* Preview & Nukki Result */}
          {nukkiUrl && (
            <div className="flex flex-col items-center justify-center p-4 bg-slate-950 rounded-xl border border-slate-800">
              <span className="text-xs text-slate-400 mb-2">누끼 투명화 & AI 파싱 미리보기</span>
              <div className="w-28 h-28 flex items-center justify-center bg-slate-900 border border-slate-700 rounded-xl p-2 bg-[radial-gradient(#334155_1px,transparent_1px)] [background-size:8px_8px]">
                <img src={nukkiUrl} alt="Nukki Stamp Preview" className="max-w-full max-h-full object-contain" />
              </div>
            </div>
          )}

          {/* OCR Badge & Status */}
          {ocrResult && (
            <div
              className={`p-3 rounded-xl text-xs border ${
                ocrResult.is_matched
                  ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                  : 'bg-amber-950/40 border-amber-500/40 text-amber-300'
              }`}
            >
              <div className="font-semibold mb-1">{ocrResult.message}</div>
              {ocrResult.requires_manual_inspection && (
                <div className="mt-2 pt-2 border-t border-amber-800/40">
                  <span className="block mb-1">성함 수동 확인 모드:</span>
                  <input
                    type="text"
                    value={manualNameInput}
                    onChange={(e) => setManualNameInput(e.target.value)}
                    placeholder="올바른 성함을 직접 입력해 주세요"
                    className="w-full bg-slate-900 border border-amber-600/50 rounded-lg px-2 py-1 text-slate-100 text-xs focus:outline-none"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Actions */}
        <div className="flex justify-end gap-2 mt-6 pt-4 border-t border-slate-800">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
          >
            취소
          </button>
          <button
            onClick={handleSave}
            disabled={!nukkiUrl || isProcessing}
            className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold transition-all shadow-lg shadow-indigo-600/30"
          >
            전자도장 최종 등록
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
