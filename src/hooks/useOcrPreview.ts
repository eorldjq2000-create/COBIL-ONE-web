import { useState, useCallback, useEffect, useRef } from 'react';

export interface OcrPreviewState {
  previewUrl: string | null;
  fileType: 'image' | 'pdf' | null;
  zoomLevel: number;
  rotation: number;
}

export const useOcrPreview = () => {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const createdUrlRef = useRef<string | null>(null);
  const [fileType, setFileType] = useState<'image' | 'pdf' | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [rotation, setRotation] = useState<number>(0);

  // 파일 업로드 시 Preview URL 생성 (기존 URL 존재 시 cleanup)
  const createPreview = useCallback((file: File) => {
    if (createdUrlRef.current) {
      URL.revokeObjectURL(createdUrlRef.current);
    }
    const isPdf = file.type === 'application/pdf' || file.name.endsWith('.pdf');
    setFileType(isPdf ? 'pdf' : 'image');
    setZoomLevel(1);
    setRotation(0);
    
    const newPreviewUrl = URL.createObjectURL(file);
    createdUrlRef.current = newPreviewUrl;
    setPreviewUrl(newPreviewUrl);
    return newPreviewUrl;
  }, []);

  // 미리보기 초기화 및 메모리 해제
  const clearPreview = useCallback(() => {
    if (createdUrlRef.current) {
      URL.revokeObjectURL(createdUrlRef.current);
      createdUrlRef.current = null;
    }
    setPreviewUrl(null);
    setFileType(null);
    setZoomLevel(1);
    setRotation(0);
  }, []);

  // Zoom & Rotate 핸들러
  const handleZoomIn = () => setZoomLevel(prev => Math.min(prev + 0.25, 2.5));
  const handleZoomOut = () => setZoomLevel(prev => Math.max(prev - 0.25, 0.5));
  const handleRotate = () => setRotation(prev => (prev + 90) % 360);

  // 언마운트 시 자동 메모리 해제
  useEffect(() => {
    return () => {
      if (createdUrlRef.current) {
        URL.revokeObjectURL(createdUrlRef.current);
      }
    };
  }, []);

  return {
    previewUrl,
    fileType,
    zoomLevel,
    rotation,
    createPreview,
    clearPreview,
    handleZoomIn,
    handleZoomOut,
    handleRotate
  };
};
