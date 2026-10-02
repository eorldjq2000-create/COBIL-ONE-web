import { useState, useCallback } from 'react';
import { toast } from 'sonner';
import {
  previewImport,
  commitImport,
  PreviewImportResponse,
  CommitImportResponse,
} from '@/lib/excel/inventoryImport';
import { loadExcelJsEngine } from '@/lib/excel/excelEngine';
import { downloadWorkbook } from '@/lib/excel/downloadWorkbook';
import { safeCell } from '@/lib/excel/safeCell';

interface UseInventoryImportProps {
  listId: string;
  folderId: string;
  folderType?: 'GENERAL' | 'CONSUMABLE';
  onSuccess?: () => void;
}

export function useInventoryImport({
  listId,
  folderId,
  folderType = 'GENERAL',
  onSuccess,
}: UseInventoryImportProps) {
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [previewData, setPreviewData] = useState<PreviewImportResponse | null>(null);
  const [customMapping, setCustomMapping] = useState<Record<string, string | null>>({});

  const loadPreview = useCallback(
    async (targetFile: File, mappingOverride?: Record<string, string | null>) => {
      setLoading(true);
      try {
        const res = await previewImport(targetFile, {
          listId,
          folderId,
          folderType,
          mapping: mappingOverride || undefined,
        });
        setPreviewData(res);
        setCustomMapping(res.mapping || {});
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '미리보기를 불러오지 못했습니다.';
        toast.error(msg);
        setPreviewData(null);
      } finally {
        setLoading(false);
      }
    },
    [listId, folderId, folderType]
  );

  const selectFile = useCallback(
    async (selectedFile: File) => {
      setFile(selectedFile);
      await loadPreview(selectedFile);
    },
    [loadPreview]
  );

  const updateMapping = useCallback(
    async (header: string, field: string | null) => {
      if (!file) return;
      const updated = { ...customMapping, [header]: field };
      setCustomMapping(updated);
      await loadPreview(file, updated);
    },
    [file, customMapping, loadPreview]
  );

  const executeCommit = useCallback(async (): Promise<CommitImportResponse | null> => {
    if (!file) {
      toast.error('등록할 엑셀 파일을 선택해주세요.');
      return null;
    }
    setLoading(true);
    try {
      const res = await commitImport(file, {
        listId,
        folderId,
        folderType,
        mapping: customMapping,
      });

      const total = res.totalProcessed || 0;
      toast.success(
        `총 ${total}건 처리 완료! (신규: ${res.countNew}건, 기존 수량합산: ${res.countUpdate}건)`
      );

      if (res.failedRows && res.failedRows.length > 0) {
        toast.warning(`${res.failedRows.length}건의 오류 행은 제외되었습니다.`);
      }

      onSuccess?.();
      return res;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '엑셀 일괄 등록 중 오류가 발생했습니다.';
      toast.error(msg);
      return null;
    } finally {
      setLoading(false);
    }
  }, [file, listId, folderId, folderType, customMapping, onSuccess]);

  const downloadErrorRows = useCallback(async () => {
    if (!previewData || previewData.rows.length === 0) return;
    const errorRows = previewData.rows.filter((r) => r.errors.length > 0);
    if (errorRows.length === 0) {
      toast.info('오류 행이 존재하지 않습니다.');
      return;
    }

    try {
      const ExcelJS = await loadExcelJsEngine('excel-error-export');
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet('오류행목록');

      const headers = [...previewData.headers, '오류 사유'];
      const headerRow = worksheet.addRow(headers);
      headerRow.eachCell((cell: { fill: unknown; font: unknown; alignment: unknown }) => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC00000' } };
        cell.font = { color: { argb: 'FFFFFFFF' }, bold: true };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      });

      for (const r of errorRows) {
        const rawObj = (r.values || {}) as Record<string, unknown>;
        const rowCells = previewData.headers.map((h) => {
          const val = rawObj[h] !== undefined ? rawObj[h] : '';
          return safeCell(val);
        });
        rowCells.push(safeCell(r.errors.join('; ')));
        worksheet.addRow(rowCells);
      }

      worksheet.columns = headers.map(() => ({ width: 18 }));
      await downloadWorkbook(workbook, '재고등록_오류행.xlsx');
      toast.success('오류 행 엑셀 다운로드가 완료되었습니다.');
    } catch (err: unknown) {
      console.error('Error row export failed:', err);
      toast.error('오류 행 엑셀 다운로드 중 오류가 발생했습니다.');
    }
  }, [previewData]);

  const reset = useCallback(() => {
    setFile(null);
    setPreviewData(null);
    setCustomMapping({});
    setLoading(false);
  }, []);

  return {
    file,
    loading,
    previewData,
    customMapping,
    selectFile,
    updateMapping,
    executeCommit,
    downloadErrorRows,
    reset,
  };
}
