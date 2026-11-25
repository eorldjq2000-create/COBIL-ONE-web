'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createUniver, LocaleType, mergeLocales, type IWorkbookData } from '@univerjs/presets';
import type { FUniver } from '@univerjs/presets';
import { UniverSheetsCorePreset } from '@univerjs/preset-sheets-core';
import UniverPresetSheetsCoreKoKR from '@univerjs/preset-sheets-core/locales/ko-KR';
import '@univerjs/preset-sheets-core/lib/index.css';
import {
  univerSnapshotToXlsxBuffer,
  xlsxBufferToUniverSnapshot,
} from '@/lib/spreadsheet/excelUniverBridge';

export interface UniverSpreadsheetProps {
  initialSnapshot?: Partial<IWorkbookData>;
  onSave?: (snapshot: IWorkbookData) => void | Promise<void>;
  onExportXlsx?: (buffer: Buffer, snapshot: IWorkbookData) => void | Promise<void>;
  onImportXlsx?: (snapshot: IWorkbookData) => void;
  className?: string;
}

export function UniverSpreadsheet({
  initialSnapshot,
  onSave,
  onExportXlsx,
  onImportXlsx,
  className = '',
}: UniverSpreadsheetProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const univerApiRef = useRef<FUniver | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const container = document.createElement('div');
    container.style.width = '100%';
    container.style.height = '100%';
    host.appendChild(container);

    const { univer, univerAPI } = createUniver({
      locale: LocaleType.KO_KR,
      locales: {
        [LocaleType.KO_KR]: mergeLocales(
          UniverPresetSheetsCoreKoKR as Record<string, Record<string, string>>
        ),
      },
      presets: [
        UniverSheetsCorePreset({
          container,
        }),
      ],
    });

    univerApiRef.current = univerAPI;
    univerAPI.createWorkbook(initialSnapshot ?? { id: 'workbook-local', name: '새 스프레드시트' });

    return () => {
      univerApiRef.current = null;
      queueMicrotask(() => {
        univer.dispose();
        container.remove();
      });
    };
  }, [initialSnapshot]);

  const saveWorkbook = useCallback(async (): Promise<IWorkbookData | null> => {
    const fWorkbook = univerApiRef.current?.getActiveWorkbook();
    if (!fWorkbook) return null;
    await fWorkbook.endEditingAsync(true);
    const snapshot = fWorkbook.save();
    if (onSave) {
      await onSave(snapshot);
    }
    return snapshot;
  }, [onSave]);

  const handleExportXlsx = useCallback(async () => {
    setBusy(true);
    try {
      const snapshot = await saveWorkbook();
      if (!snapshot) return;
      const buffer = await univerSnapshotToXlsxBuffer(snapshot);
      if (onExportXlsx) {
        await onExportXlsx(buffer, snapshot);
        return;
      }
      const blob = new Blob([new Uint8Array(buffer)], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${snapshot.name || 'spreadsheet'}.xlsx`;
      anchor.click();
      URL.revokeObjectURL(url);
    } finally {
      setBusy(false);
    }
  }, [onExportXlsx, saveWorkbook]);

  const handleImportXlsx = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file || !univerApiRef.current) return;
      setBusy(true);
      try {
        const arrayBuffer = await file.arrayBuffer();
        const snapshot = await xlsxBufferToUniverSnapshot(arrayBuffer, {
          name: file.name.replace(/\.xlsx$/i, ''),
        });
        univerApiRef.current.createWorkbook(snapshot);
        onImportXlsx?.(snapshot);
      } finally {
        setBusy(false);
      }
    },
    [onImportXlsx]
  );

  return (
    <div className={`flex flex-col w-full h-full ${className}`}>
      <div className="flex items-center gap-2 px-3 py-2 border-b bg-background">
        <button
          type="button"
          disabled={busy}
          onClick={() => void saveWorkbook()}
          className="px-3 py-1.5 text-sm font-medium rounded border hover:bg-muted disabled:opacity-50"
        >
          저장
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => fileInputRef.current?.click()}
          className="px-3 py-1.5 text-sm font-medium rounded border hover:bg-muted disabled:opacity-50"
        >
          XLSX 불러오기
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleExportXlsx()}
          className="px-3 py-1.5 text-sm font-medium rounded border hover:bg-muted disabled:opacity-50"
        >
          XLSX 내보내기
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx"
          onChange={(e) => void handleImportXlsx(e)}
          className="hidden"
          aria-label="XLSX 파일 선택"
        />
      </div>
      <div ref={hostRef} className="flex-1 min-h-[480px] w-full" />
    </div>
  );
}
