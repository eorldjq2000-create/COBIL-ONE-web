'use client';

import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import type { ScanResolveItem } from '@/lib/barcode/resolveScan';
import { useSerialManager } from './scan-handler/useSerialManager';

interface Props { listId: string; onClose: () => void }
export function useScanResultHandler(_props: Props) {
  const { t } = useLanguage();
  const [scanResult, setScanResult] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState('');
  const [isManualMode, setIsManualMode] = useState(false);
  const [scannerKey, setScannerKey] = useState(0);
  const [isRegistering, setIsRegistering] = useState(false);
  const [newItemName, setNewItemName] = useState('');
  const [newItemQty, setNewItemQty] = useState<number | ''>('');
  const [scannedItem, setScannedItem] = useState<unknown>(null);
  const [actionType, setActionType] = useState<'add' | 'subtract'>('add');
  const [actionQty, setActionQty] = useState<number | ''>('');
  const [isMemoOpen, setIsMemoOpen] = useState(false);
  const [memo, setMemo] = useState('');
  const [ambiguousItems, setAmbiguousItems] = useState<ScanResolveItem[] | null>(null);
  const serials = useSerialManager(setActionQty);
  const isProcessingRef = useRef(false);
  const handleBarcodeScannedRef = useRef<(text: string) => void>(() => {});
  const pending = async (..._args: unknown[]) => { toast.info(t('바코드 입출고·즉시 품목 등록은 준비 중입니다.')); };
  const preventAndInform = async (event: React.FormEvent) => { event.preventDefault(); await pending(); };
  const resetState = () => {
    setScanResult(null); setScannedItem(null); setIsRegistering(false); setIsManualMode(false);
    setAmbiguousItems(null); setScannerKey(previous => previous + 1); serials.resetSerials();
  };
  return {
    scanResult, manualInput, setManualInput, isManualMode, setIsManualMode, isProcessing: false, scannerKey,
    isRegistering, newItemName, setNewItemName, newItemQty, setNewItemQty, scannedItem, folderName: t('준비 중'),
    actionType, setActionType, actionQty, setActionQty, availableSerials: serials.availableSerials,
    selectedSerialsToSubtract: serials.selectedSerialsToSubtract, serialsToAdd: serials.serialsToAdd,
    inputSerial: serials.inputSerial, setInputSerial: serials.setInputSerial, isMemoOpen, setIsMemoOpen, memo, setMemo,
    isProcessingRef, handleBarcodeScannedRef, handleScanProcess: pending, handleManualSubmit: preventAndInform,
    handleAddSerialTag: serials.handleAddSerialTag, handleRemoveSerialTag: serials.handleRemoveSerialTag,
    handleToggleSubtractSerial: serials.handleToggleSubtractSerial, handleActionSubmit: preventAndInform,
    handleRegisterSubmit: preventAndInform, resetState, ambiguousItems, setAmbiguousItems, selectAmbiguousItem: pending,
  };
}
