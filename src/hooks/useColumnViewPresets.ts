'use client';

import { useState, useCallback } from 'react';

export interface ColumnConfig {
  id: string;
  label: string;
  width?: number; // 픽셀 너비
  visible: boolean;
  minWidth?: number;
}

export interface ColumnPresetState {
  columns: ColumnConfig[];
  updateWidth: (id: string, newWidth: number) => void;
  toggleVisibility: (id: string) => void;
  resetToDefault: () => void;
  isCustomized: boolean;
}

export function applyColumnWidthUpdate(
  columns: ColumnConfig[],
  id: string,
  newWidth: number
): ColumnConfig[] {
  return columns.map((col) => {
    if (col.id === id) {
      const minW = col.minWidth || 60;
      return { ...col, width: Math.max(minW, newWidth) };
    }
    return col;
  });
}

export function toggleColumnVisibilityState(
  columns: ColumnConfig[],
  id: string
): ColumnConfig[] {
  return columns.map((col) =>
    col.id === id ? { ...col, visible: !col.visible } : col
  );
}

export function useColumnViewPresets(
  tableId: string,
  defaultColumns: ColumnConfig[]
): ColumnPresetState {
  const storageKey = `cobil_grid_preset_${tableId}`;

  const [columns, setColumns] = useState<ColumnConfig[]>(() => {
    if (typeof window === 'undefined') return defaultColumns;
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed: Record<string, Partial<ColumnConfig>> = JSON.parse(saved);
        return defaultColumns.map((col) => ({
          ...col,
          width: parsed[col.id]?.width ?? col.width,
          visible: parsed[col.id]?.visible ?? col.visible,
        }));
      }
    } catch {
      // 로컬스토리지 파싱 실패 시 기본값 사용
    }
    return defaultColumns;
  });

  const saveToStorage = useCallback(
    (newCols: ColumnConfig[]) => {
      if (typeof window === 'undefined') return;
      try {
        const toSave = newCols.reduce(
          (acc, col) => {
            acc[col.id] = { width: col.width, visible: col.visible };
            return acc;
          },
          {} as Record<string, Partial<ColumnConfig>>
        );
        localStorage.setItem(storageKey, JSON.stringify(toSave));
      } catch {
        // storage quota error 무시
      }
    },
    [storageKey]
  );

  const updateWidth = useCallback(
    (id: string, newWidth: number) => {
      setColumns((prev) => {
        const next = applyColumnWidthUpdate(prev, id, newWidth);
        saveToStorage(next);
        return next;
      });
    },
    [saveToStorage]
  );

  const toggleVisibility = useCallback(
    (id: string) => {
      setColumns((prev) => {
        const next = toggleColumnVisibilityState(prev, id);
        saveToStorage(next);
        return next;
      });
    },
    [saveToStorage]
  );

  const resetToDefault = useCallback(() => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem(storageKey);
    }
    setColumns(defaultColumns);
  }, [defaultColumns, storageKey]);

  const isCustomized = columns.some((col, idx) => {
    const def = defaultColumns[idx];
    return col.width !== def?.width || col.visible !== def?.visible;
  });

  return {
    columns,
    updateWidth,
    toggleVisibility,
    resetToDefault,
    isCustomized,
  };
}
