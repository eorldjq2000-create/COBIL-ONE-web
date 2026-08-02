/**
 * IndexedDB Temporary Vault Hook for Network Outage Recovery & Clean-up
 */

import { useRef, useCallback, useEffect } from 'react';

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

  useEffect(() => {
    return () => {
      clearBlobUrls();
    };
  }, [clearBlobUrls]);

  return { registerBlobUrl, clearBlobUrls };
}
