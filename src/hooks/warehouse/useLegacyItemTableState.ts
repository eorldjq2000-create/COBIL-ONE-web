import { useRef, useState } from 'react';
import type { Item, EditableItemField } from '../useItemTable';

export function useLegacyItemTableState() {
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editField, setEditField] = useState<EditableItemField | null>(null);
  const [editValue, setEditValue] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [isAddingItem, setIsAddingItem] = useState(false);
  const [newItem, setNewItem] = useState({ item_name: '', spec: '', location: '', item_type: '', sku_code: '',
    quantity: 0, price: 0, unit: '', safety_stock: 0, max_stock: 0, expiration_date: '', target_client: '' });
  const [itemToDelete, setItemToDelete] = useState<Item | null>(null);
  const [isMoveModalOpen, setIsMoveModalOpen] = useState(false);
  const [targetMoveFolder, setTargetMoveFolder] = useState('');
  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(new Set());
  const [lastSelectedId, setLastSelectedId] = useState<string | null>(null);
  const [sortColumn, setSortColumn] = useState<'item_name' | 'sku_code' | 'quantity' | 'safety_stock' | 'status' | 'expiration_date' | 'target_client' | 'price'>('item_name');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const handleSort = (column: typeof sortColumn) => {
    if (sortColumn === column) setSortDirection(previous => previous === 'asc' ? 'desc' : 'asc');
    else { setSortColumn(column); setSortDirection('asc'); }
  };
  return {
    searchQuery, setSearchQuery, currentPage, setCurrentPage, editingId, setEditingId, editField, setEditField,
    editValue, setEditValue, inputRef, isAdding, setIsAdding, isAddingItem, setIsAddingItem, newItem, setNewItem,
    itemToDelete, setItemToDelete, isMoveModalOpen, setIsMoveModalOpen, targetMoveFolder, setTargetMoveFolder,
    selectedItemIds, setSelectedItemIds, lastSelectedId, setLastSelectedId, sortColumn, sortDirection, handleSort,
  };
}
