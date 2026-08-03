/**
 * IndexedDB Temporary Vault Hook for Network Outage Recovery & Clean-up
 */

import { useRef, useCallback, useEffect } from 'react';
import localforage from 'localforage';

const OCR_VAULT_KEY = 'ocr_temp_vault_data';

// Configure localforage instance for OCR Vault
const ocrForage = localforage.createInstance({
  name: 'CobilOne_OcrVault',
  storeName: 'ocr_temp_store',
});

export function useOcrTempVault() {
  const activeBlobUrls = useRef<string[]>([]);

  const registerBlobUrl = useCallback((url: string) => {
    activeBlobUrls.current.push(url);
  }, []);

  const clearBlobUrls = useCallback(() => {
    activeBlobUrls.current.forEach((url) => {
      try {
        URL.revokeObjectURL(url);
      } catch (e) {
        // ignore
      }
    });
    activeBlobUrls.current = [];
  }, []);
  
  const saveToVault = useCallback(async (file: File) => {
    try {
      await ocrForage.setItem(OCR_VAULT_KEY, file);
      console.log('[OCR Vault] File saved to IndexedDB successfully.');
    } catch (err) {
      console.error('[OCR Vault] Failed to save file to IndexedDB.', err);
    }
  }, []);
  
  const loadFromVault = useCallback(async (): Promise<File | null> => {
    try {
      const file = await ocrForage.getItem<File>(OCR_VAULT_KEY);
      return file || null;
    } catch (err) {
      console.error('[OCR Vault] Failed to load file from IndexedDB.', err);
      return null;
    }
  }, []);
  
  const clearVault = useCallback(async () => {
    try {
      await ocrForage.removeItem(OCR_VAULT_KEY);
      console.log('[OCR Vault] IndexedDB cleaned up.');
    } catch (err) {
      console.error('[OCR Vault] Failed to clean up IndexedDB.', err);
    }
    clearBlobUrls();
  }, [clearBlobUrls]);

  useEffect(() => {
    return () => {
      // Don't auto-clear IndexedDB on unmount, only clear blob URLs to avoid memory leaks.
      clearBlobUrls();
    };
  }, [clearBlobUrls]);

  return { registerBlobUrl, clearBlobUrls, saveToVault, loadFromVault, clearVault };
}

