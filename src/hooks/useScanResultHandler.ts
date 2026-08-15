"use client";

import { useRef, useState } from "react";
import { collection, query, where, getDocs, getDoc, doc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useSerialManager } from "./scan-handler/useSerialManager";
import { useScanApiActions } from "./scan-handler/useScanApiActions";

interface UseScanResultHandlerProps {
  listId: string;
  onClose: () => void;
}

export function useScanResultHandler({ listId, onClose }: UseScanResultHandlerProps) {
  const [scanResult, setScanResult] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState("");
  const [isManualMode, setIsManualMode] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [scannerKey, setScannerKey] = useState(0);

  // New Registration State
  const [isRegistering, setIsRegistering] = useState(false);
  const [newItemName, setNewItemName] = useState("");
  const [newItemQty, setNewItemQty] = useState<number | "">(1);

  // Existing Item State
  const [scannedItem, setScannedItem] = useState<any | null>(null);
  const [folderName, setFolderName] = useState<string>("위치 미지정");

  // Action State
  const [actionType, setActionType] = useState<'add' | 'subtract'>('add');
  const [actionQty, setActionQty] = useState<number | "">(1);

  // Memo State
  const [isMemoOpen, setIsMemoOpen] = useState(false);
  const [memo, setMemo] = useState("");

  const isProcessingRef = useRef(false);
  const handleBarcodeScannedRef = useRef<(text: string) => void>(() => {});
  const { appUser } = useAuth();

  const serialManager = useSerialManager(setActionQty);
  const apiActions = useScanApiActions({ listId, onClose, setIsProcessing });

  const calculateStatus = (qty: number, safety: number) => {
    if (qty === 0) return "품절";
    if (qty < safety) return "부족";
    return "정상";
  };

  const handleScanProcess = async (code: string) => {
    if (!code || !appUser?.company_code) return;
    setIsProcessing(true);

    try {
      const itemsRef = collection(db, "Companies", appUser.company_code, "Lists", listId, "Items");
      const q = query(itemsRef, where("sku_code", "==", code));
      const querySnapshot = await getDocs(q);

      if (querySnapshot.empty) {
        toast.info(`새로운 바코드입니다. 자재를 등록해주세요.`);
        setScanResult(code);
        setIsRegistering(true);
        setIsProcessing(false);
        isProcessingRef.current = false;
        return;
      }

      const itemDoc = querySnapshot.docs[0];
      const itemData = itemDoc.data();

      let fName = "위치 미지정";
      if (itemData.folder_id && itemData.folder_id !== "unassigned") {
        const folderRef = doc(db, "Companies", appUser.company_code, "Lists", listId, "Folders", itemData.folder_id);
        const folderSnap = await getDoc(folderRef);
        if (folderSnap.exists()) {
          fName = folderSnap.data().folder_name;
        }
      }

      const serialsRef = collection(db, "Companies", appUser.company_code, "Lists", listId, "Items", itemDoc.id, "Serials");
      const serialsQ = query(serialsRef, where("status", "==", "IN"));
      const serialsSnap = await getDocs(serialsQ);
      const serials = serialsSnap.docs.map(d => ({ id: d.id, ...d.data() }));

      setFolderName(fName);
      serialManager.setAvailableSerials(serials);
      setScannedItem({ id: itemDoc.id, ...itemData });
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
    } catch (error) {
      console.error(error);
      toast.error("처리 중 오류가 발생했습니다.");
      setIsProcessing(false);
      isProcessingRef.current = false;
      setScanResult(null);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleScanProcess(manualInput);
  };

  const handleActionSubmit = async (e: React.FormEvent) => {
    await apiActions.handleActionSubmit({
      e,
      scannedItem,
      actionQty,
      actionType,
      memo,
      serialsToAdd: serialManager.serialsToAdd,
      selectedSerialsToSubtract: serialManager.selectedSerialsToSubtract,
    });
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    await apiActions.handleRegisterSubmit({
      e,
      scanResult,
      newItemName,
      newItemQty,
      calculateStatus,
    });
  };

  const resetState = () => {
    setScanResult(null);
    setScannedItem(null);
    setIsRegistering(false);
    setIsManualMode(false);
    setScannerKey(prev => prev + 1);
    serialManager.resetSerials();
  };

  return {
    scanResult,
    manualInput,
    setManualInput,
    isManualMode,
    setIsManualMode,
    isProcessing,
    scannerKey,
    isRegistering,
    newItemName,
    setNewItemName,
    newItemQty,
    setNewItemQty,
    scannedItem,
    folderName,
    actionType,
    setActionType,
    actionQty,
    setActionQty,
    availableSerials: serialManager.availableSerials,
    selectedSerialsToSubtract: serialManager.selectedSerialsToSubtract,
    serialsToAdd: serialManager.serialsToAdd,
    inputSerial: serialManager.inputSerial,
    setInputSerial: serialManager.setInputSerial,
    isMemoOpen,
    setIsMemoOpen,
    memo,
    setMemo,
    isProcessingRef,
    handleBarcodeScannedRef,
    handleScanProcess,
    handleManualSubmit,
    handleAddSerialTag: serialManager.handleAddSerialTag,
    handleRemoveSerialTag: serialManager.handleRemoveSerialTag,
    handleToggleSubtractSerial: serialManager.handleToggleSubtractSerial,
    handleActionSubmit,
    handleRegisterSubmit,
    resetState
  };
}
