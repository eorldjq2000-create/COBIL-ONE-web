"use client";

import { useRef, useState } from "react";
import { collection, query, where, getDocs, getDoc, doc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { useUnifiedScan } from "@/hooks/scan/useUnifiedScan";
import type { ScanResolveItem } from "@/lib/barcode/resolveScan";
import { useSerialManager } from "./scan-handler/useSerialManager";
import { useScanApiActions } from "./scan-handler/useScanApiActions";

interface UseScanResultHandlerProps {
  listId: string;
  onClose: () => void;
}

export function useScanResultHandler({ listId, onClose }: UseScanResultHandlerProps) {
  const { t } = useLanguage(), { appUser } = useAuth(), { scan: scanUnified } = useUnifiedScan();

  const [scanResult, setScanResult] = useState<string | null>(null), [manualInput, setManualInput] = useState(""), [isManualMode, setIsManualMode] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false), [scannerKey, setScannerKey] = useState(0);
  const [ambiguousItems, setAmbiguousItems] = useState<ScanResolveItem[] | null>(null), [isRegistering, setIsRegistering] = useState(false);
  const [newItemName, setNewItemName] = useState(""), [newItemQty, setNewItemQty] = useState<number | "">(1);
  const [scannedItem, setScannedItem] = useState<any | null>(null), [folderName, setFolderName] = useState<string>("위치 미지정");
  const [actionType, setActionType] = useState<'add' | 'subtract'>('add'), [actionQty, setActionQty] = useState<number | "">(1);
  const [isMemoOpen, setIsMemoOpen] = useState(false), [memo, setMemo] = useState("");

  const isProcessingRef = useRef(false);
  const handleBarcodeScannedRef = useRef<(text: string) => void>(() => {});
  const serialManager = useSerialManager(setActionQty);
  const apiActions = useScanApiActions({ listId, onClose, setIsProcessing });

  const calculateStatus = (qty: number, safety: number) => {
    if (qty === 0) return "품절";
    return qty < safety ? "부족" : "정상";
  };

  const loadItemDetails = async (itemId: string, code: string) => {
    if (!appUser?.company_code) return;
    const itemRef = doc(db, "Companies", appUser.company_code, "Lists", listId, "Items", itemId);
    const itemSnap = await getDoc(itemRef);
    const itemData = itemSnap.exists() ? itemSnap.data() : {};

    let fName = "위치 미지정";
    if (itemData.folder_id && itemData.folder_id !== "unassigned") {
      const folderRef = doc(db, "Companies", appUser.company_code, "Lists", listId, "Folders", itemData.folder_id);
      const folderSnap = await getDoc(folderRef);
      if (folderSnap.exists()) fName = folderSnap.data().folder_name;
    }

    const serialsRef = collection(db, "Companies", appUser.company_code, "Lists", listId, "Items", itemId, "Serials");
    const serialsSnap = await getDocs(query(serialsRef, where("status", "==", "IN")));
    const serials = serialsSnap.docs.map(d => ({ id: d.id, ...d.data() }));

    setFolderName(fName);
    serialManager.setAvailableSerials(serials);
    setScannedItem({ id: itemId, ...itemData });
    setScanResult(code);
    setActionQty(1);
    setActionType('add');
    serialManager.setSelectedSerialsToSubtract([]);
    serialManager.setSerialsToAdd([]);
    serialManager.setInputSerial("");
    setMemo("");
    setIsMemoOpen(false);
    setIsProcessing(false);
    isProcessingRef.current = false;
  };

  const selectAmbiguousItem = async (item: ScanResolveItem) => {
    setAmbiguousItems(null);
    setIsProcessing(true);
    try {
      await loadItemDetails(item.id, item.sku_code || scanResult || "");
    } catch {
      toast.error(t('처리 중 오류가 발생했습니다.'));
      setIsProcessing(false);
      isProcessingRef.current = false;
    }
  };

  const handleScanProcess = async (code: string) => {
    if (!code || !appUser?.company_code) return;
    setIsProcessing(true);

    try {
      const scanRes = await scanUnified(code);
      if (!scanRes) {
        setIsProcessing(false);
        isProcessingRef.current = false;
        return;
      }

      if (scanRes.status === 'NOT_FOUND') {
        toast.info(t('새로운 바코드입니다. 자재를 등록해주세요.'));
        setScanResult(code);
        setIsRegistering(true);
        setIsProcessing(false);
        isProcessingRef.current = false;
        return;
      }

      const currentWhItems = (scanRes.items || []).filter(it => it.listId === listId);

      if (scanRes.status === 'FOUND') {
        const item = scanRes.items[0];
        if (item.listId === listId) {
          await loadItemDetails(item.id, code);
        } else {
          toast.info(t('다른 창고에 등록된 품목입니다.'));
          setIsProcessing(false);
          isProcessingRef.current = false;
          setScanResult(null);
        }
        return;
      }

      if (scanRes.status === 'AMBIGUOUS') {
        if (currentWhItems.length === 0) {
          toast.info(t('다른 창고에 등록된 품목입니다.'));
          setIsProcessing(false);
          isProcessingRef.current = false;
          setScanResult(null);
          return;
        }
        if (currentWhItems.length === 1) {
          await loadItemDetails(currentWhItems[0].id, code);
          return;
        }
        setAmbiguousItems(currentWhItems);
        toast.info(t('동일한 바코드의 품목이 여러 개 있습니다. 품목을 선택해주세요.'));
        setIsProcessing(false);
        isProcessingRef.current = false;
        return;
      }

      toast.error(t('처리 중 오류가 발생했습니다.'));
      setIsProcessing(false);
      isProcessingRef.current = false;
      setScanResult(null);
    } catch (error) {
      console.error(error);
      toast.error(t('처리 중 오류가 발생했습니다.'));
      setIsProcessing(false);
      isProcessingRef.current = false;
      setScanResult(null);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => { e.preventDefault(); handleScanProcess(manualInput); };

  const handleActionSubmit = async (e: React.FormEvent) => {
    await apiActions.handleActionSubmit({
      e, scannedItem, actionQty, actionType, memo,
      serialsToAdd: serialManager.serialsToAdd,
      selectedSerialsToSubtract: serialManager.selectedSerialsToSubtract,
    });
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    await apiActions.handleRegisterSubmit({ e, scanResult, newItemName, newItemQty, calculateStatus });
  };

  const resetState = () => {
    setScanResult(null);
    setScannedItem(null);
    setIsRegistering(false);
    setIsManualMode(false);
    setAmbiguousItems(null);
    setScannerKey(prev => prev + 1);
    serialManager.resetSerials();
  };

  return {
    scanResult, manualInput, setManualInput, isManualMode, setIsManualMode,
    isProcessing, scannerKey, isRegistering, newItemName, setNewItemName,
    newItemQty, setNewItemQty, scannedItem, folderName, actionType, setActionType,
    actionQty, setActionQty, availableSerials: serialManager.availableSerials,
    selectedSerialsToSubtract: serialManager.selectedSerialsToSubtract,
    serialsToAdd: serialManager.serialsToAdd, inputSerial: serialManager.inputSerial,
    setInputSerial: serialManager.setInputSerial, isMemoOpen, setIsMemoOpen, memo, setMemo,
    isProcessingRef, handleBarcodeScannedRef, handleScanProcess, handleManualSubmit,
    handleAddSerialTag: serialManager.handleAddSerialTag,
    handleRemoveSerialTag: serialManager.handleRemoveSerialTag,
    handleToggleSubtractSerial: serialManager.handleToggleSubtractSerial,
    handleActionSubmit, handleRegisterSubmit, resetState,
    ambiguousItems, setAmbiguousItems, selectAmbiguousItem,
  };
}
