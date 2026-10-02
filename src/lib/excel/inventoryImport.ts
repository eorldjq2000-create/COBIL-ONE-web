import { apiFetch } from '@/lib/apiClient';
import { toast } from 'sonner';

export interface ImportOptions {
  listId: string;
  folderId: string;
  folderType?: 'GENERAL' | 'CONSUMABLE';
  mapping?: Record<string, string | null>;
}

export interface PreviewRow {
  row: number;
  item_name: string;
  action: 'new' | 'update';
  errors: string[];
  values?: Record<string, unknown>;
}

export interface PreviewImportResponse {
  mode: 'preview';
  headers: string[];
  mapping: Record<string, string | null>;
  unmappedHeaders: string[];
  rows: PreviewRow[];
  summary: {
    total: number;
    valid: number;
    invalid: number;
    new: number;
    update: number;
  };
}

export interface CommitImportResponse {
  mode: 'commit';
  success: boolean;
  countNew: number;
  countUpdate: number;
  totalProcessed: number;
  failedRows: Array<{
    row: number;
    errors: string[];
    raw: Record<string, unknown>;
  }>;
}

export async function previewImport(
  file: File,
  opts: ImportOptions
): Promise<PreviewImportResponse> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('listId', opts.listId);
  formData.append('folderId', opts.folderId);
  formData.append('folderType', opts.folderType || 'GENERAL');
  formData.append('mode', 'preview');
  if (opts.mapping) {
    formData.append('mapping', JSON.stringify(opts.mapping));
  }

  const res = await apiFetch('/api/inventory/excel-import', {
    method: 'POST',
    body: formData,
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `미리보기 실패 (${res.status})`);
  }
  return data;
}

export async function commitImport(
  file: File,
  opts: ImportOptions
): Promise<CommitImportResponse> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('listId', opts.listId);
  formData.append('folderId', opts.folderId);
  formData.append('folderType', opts.folderType || 'GENERAL');
  formData.append('mode', 'commit');
  if (opts.mapping) {
    formData.append('mapping', JSON.stringify(opts.mapping));
  }

  const res = await apiFetch('/api/inventory/excel-import', {
    method: 'POST',
    body: formData,
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `엑셀 등록 실패 (${res.status})`);
  }
  return data;
}

export const importFromExcel = async (
  e: React.ChangeEvent<HTMLInputElement>,
  listId: string,
  folderId: string,
  _companyCode: string | null,
  folderType: 'GENERAL' | 'CONSUMABLE' = 'GENERAL'
) => {
  const file = e.target.files?.[0];
  if (!file) return;
  e.target.value = '';

  try {
    toast.info('엑셀 데이터를 처리하는 중입니다...');
    const resData = await commitImport(file, { listId, folderId, folderType });

    const countNew = resData.countNew || 0;
    const countUpdate = resData.countUpdate || 0;
    const totalProcessed = countNew + countUpdate;

    if (totalProcessed > 0) {
      toast.success(
        `총 ${totalProcessed}건 처리 완료! (신규: ${countNew}건, 기존 수량합산: ${countUpdate}건)`
      );
    } else {
      toast.error('유효한 자재 데이터(자재명)를 찾을 수 없습니다.');
    }
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : '엑셀 업로드 중 오류가 발생했습니다.';
    toast.error(msg);
  }
};
