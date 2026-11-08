'use client';

import { use, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useV2Item } from '@/hooks/v2/useV2Item';
import { useWarehouseScope } from './warehouse/useWarehouseScope';
import { useWarehouseRows } from './warehouse/useWarehouseRows';
import { uuid } from './warehouse/v2Schemas';
import type { WarehouseRow, LocationRow } from './warehouse/v2Types';
import type { Folder } from './warehouse-detail/types';
import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';

export type { Folder };
export function useWarehouseDetail(paramsPromise: Promise<{ id: string }>) {
  const { id: list_id } = use(paramsPromise);
  const { appUser } = useAuth();
  const { t } = useLanguage();
  const scope = useWarehouseScope();
  const valid = uuid.safeParse(list_id).success;
  const warehouse = useV2Item<WarehouseRow>('warehouses', list_id, { ...scope, enabled: scope.enabled && valid });
  const locations = useWarehouseRows<LocationRow>('stock-locations', 'stock_location', { filters: { warehouse_id: list_id } }, valid);
  const folders: Folder[] = (locations.data ?? []).map(row => ({ folder_id: row.id, list_id: row.warehouse_id, folder_name: row.name }));
  const [selectedFolderId, setSelectedFolderId] = useState('all');
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderType, setNewFolderType] = useState<'GENERAL' | 'CONSUMABLE'>('GENERAL');
  const [isAddingFolder, setIsAddingFolder] = useState(false);
  const [draggedOverFolderId, setDraggedOverFolderId] = useState<string | null>(null);
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editingFolderName, setEditingFolderName] = useState('');
  const [deletingFolder, setDeletingFolder] = useState<Folder | null>(null);
  const [deleteOption, setDeleteOption] = useState<'KEEP_ITEMS' | 'DELETE_ITEMS'>('KEEP_ITEMS');
  const pending = async () => { toast.info(t('기존 폴더 작업은 준비 중입니다. 보관위치 관리에서 설정하세요.')); };
  return {
    list_id, appUser, canUseScanner: false, canUseExcel: false,
    listName: warehouse.error ? t('창고 조회 실패') : warehouse.data?.name ?? t('불러오는 중...'),
    folders, selectedFolderId, setSelectedFolderId, isScannerOpen, setIsScannerOpen,
    newFolderName, setNewFolderName, newFolderType, setNewFolderType, isAddingFolder, setIsAddingFolder,
    draggedOverFolderId, setDraggedOverFolderId, editingFolderId, setEditingFolderId, editingFolderName, setEditingFolderName,
    deletingFolder, setDeletingFolder, deleteOption, setDeleteOption, generalFolders: folders, consumableFolders: [] as Folder[],
    handleAddFolder: pending, handleSaveFolderName: async (_id: string) => pending(), handleDeleteFolder: pending,
    handleDrop: async (event: React.DragEvent, _id: string) => { event.preventDefault(); setDraggedOverFolderId(null); await pending(); },
  };
}
