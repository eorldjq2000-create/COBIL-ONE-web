import { useState, useCallback, useRef, useEffect } from 'react';
import { createWorker, Worker } from 'tesseract.js';

interface OcrOptions {
  onProgress?: (progress: number) => void;
  lang?: string;
}

export function useOcrProcessor() {
  const [isProcessing, setIsProcessing] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const workerRef = useRef<Worker | null>(null);

  // Initialize worker (Singleton-like pattern per hook instance)
  useEffect(() => {
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate();
      }
    };
  }, []);

  const preprocessImageForOCR = async (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error("Cannot get 2d context"));
          return;
        }

        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imageData.data;

        // Grayscale & Contrast (Tip 2: 캔버스 전처리 적용)
        const contrast = 60; // 0 ~ 255
        const factor = (259 * (contrast + 255)) / (255 * (259 - contrast));

        for (let i = 0; i < data.length; i += 4) {
          // Grayscale
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const gray = 0.299 * r + 0.587 * g + 0.114 * b;

          // Contrast
          let newValue = factor * (gray - 128) + 128;
          if (newValue > 255) newValue = 255;
          if (newValue < 0) newValue = 0;

          data[i] = newValue; // R
          data[i + 1] = newValue; // G
          data[i + 2] = newValue; // B
        }

        ctx.putImageData(imageData, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error("Failed to load image for preprocessing"));
      img.src = URL.createObjectURL(file);
    });
  };

  const processImage = useCallback(async (file: File, options?: OcrOptions) => {
    setIsProcessing(true);
    setOcrProgress(0);
    try {
      // 1. Pre-process Image (Tip 2)
      const processedImageUrl = await preprocessImageForOCR(file);

      // 2. Initialize worker if not already running
      if (!workerRef.current) {
        // Tip 1: Default cacheMethod is 'write' which uses IndexedDB for caching kor.traineddata
        workerRef.current = await createWorker('kor', 1, {
          logger: (m) => {
            if (m.status === 'recognizing text' && options?.onProgress) {
              setOcrProgress(m.progress * 100);
              options.onProgress(m.progress * 100);
            }
          }
        });
      }

      // 3. Run OCR
      const { data: { text } } = await workerRef.current.recognize(processedImageUrl);
      return text;
    } catch (error) {
      console.error('OCR Processing Error:', error);
      throw error;
    } finally {
      setIsProcessing(false);
    }
  }, []);

  return {
    processImage,
    isProcessing,
    ocrProgress,
  };
}
