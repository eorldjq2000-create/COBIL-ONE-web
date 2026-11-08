'use client';

import { useState } from 'react';
import type { PreviewResponse } from './convertModal.logic';

export interface UseContractPreviewParams {
  quotation_id: string;
  client_id?: string;
  valid_from: string;
  valid_to: string;
  resolutions?: Record<string, boolean | 'SHORTEN'>;
  enabled?: boolean;
}

export function useContractPreview(_params: UseContractPreviewParams) {
  const [loading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);

  return {
    loading,
    error,
    setError,
    preview,
    setPreview,
  };
}
