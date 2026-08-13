"use client"

import { useRef, useState } from "react"
import { collection, query, where, getDocs, getDoc, doc } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { toast } from "sonner"
import { useAuth } from "@/contexts/AuthContext"
import { useApiClient } from "@/lib/apiClient"

interface UseScanResultHandlerProps {
  listId: string
  onClose: () => void
}

export function useScanResultHandler({ listId, onClose }: UseScanResultHandlerProps) {
  const [scanResult, setScanResult] = useState<string | null>(null)
  const [manualInput, setManualInput] = useState("")
  const [isManualMode, setIsManualMode] = useState(false)
  const [isProcessing, setIsProcessing] = useState(false)
  const [scannerKey, setScannerKey] = useState(0)

  // New Registration State
  const [isRegistering, setIsRegistering] = useState(false)
  const [newItemName, setNewItemName] = useState("")
  const [newItemQty, setNewItemQty] = useState<number | "">(1)

  // Existing Item State
  const [scannedItem, setScannedItem] = useState<any | null>(null)
  const [folderName, setFolderName] = useState<string>("위치 미지정")

  // Action State
  const [actionType, setActionType] = useState<'add' | 'subtract'>('add')
  const [actionQty, setActionQty] = useState<number | "">(1)

  // Serials State
  const [availableSerials, setAvailableSerials] = useState<any[]>([])
  const [selectedSerialsToSubtract, setSelectedSerialsToSubtract] = useState<string[]>([])
  const [serialsToAdd, setSerialsToAdd] = useState<string[]>([])
  const [inputSerial, setInputSerial] = useState("")

  // Memo State
  const [isMemoOpen, setIsMemoOpen] = useState(false)
  const [memo, setMemo] = useState("")

  const isProcessingRef = useRef(false)
  const handleBarcodeScannedRef = useRef<(text: string) => void>(() => {})
  const { appUser } = useAuth()
  const apiFetch = useApiClient()

  const calculateStatus = (qty: number, safety: number) => {
    if (qty === 0) return "품절"
    if (qty < safety) return "부족"
    return "정상"
  }

  const handleScanProcess = async (code: string) => {
    if (!code || !appUser?.company_code) return
    setIsProcessing(true)

    try {
      const itemsRef = collection(db, "Companies", appUser.company_code, "Lists", listId, "Items")
      const q = query(itemsRef, where("sku_code", "==", code))
      const querySnapshot = await getDocs(q)

      if (querySnapshot.empty) {
        toast.info(`새로운 바코드입니다. 자재를 등록해주세요.`)
        setScanResult(code)
        setIsRegistering(true)
        setIsProcessing(false)
        isProcessingRef.current = false
        return
      }

      const itemDoc = querySnapshot.docs[0]
      const itemData = itemDoc.data()

      let fName = "위치 미지정"
      if (itemData.folder_id && itemData.folder_id !== "unassigned") {
        const folderRef = doc(db, "Companies", appUser.company_code, "Lists", listId, "Folders", itemData.folder_id)
        const folderSnap = await getDoc(folderRef)
        if (folderSnap.exists()) {
          fName = folderSnap.data().folder_name
        }
      }

      const serialsRef = collection(db, "Companies", appUser.company_code, "Lists", listId, "Items", itemDoc.id, "Serials")
      const serialsQ = query(serialsRef, where("status", "==", "IN"))
      const serialsSnap = await getDocs(serialsQ)
      const serials = serialsSnap.docs.map(d => ({ id: d.id, ...d.data() }))

      setFolderName(fName)
      setAvailableSerials(serials)
      setScannedItem({ id: itemDoc.id, ...itemData })
      setScanResult(code)
      setActionQty(1)
      setActionType('add')
      setSelectedSerialsToSubtract([])
      setSerialsToAdd([])
      setInputSerial("")
      setMemo("")
      setIsMemoOpen(false)
      setIsProcessing(false)
      isProcessingRef.current = false
      return
    } catch (error) {
      console.error(error)
      toast.error("처리 중 오류가 발생했습니다.")
      setIsProcessing(false)
      isProcessingRef.current = false
      setScanResult(null)
    }
  }

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    handleScanProcess(manualInput)
  }

  const handleAddSerialTag = () => {
    const cleaned = inputSerial.trim()
    if (!cleaned) return
    if (serialsToAdd.includes(cleaned)) {
      toast.warning("이미 추가된 시리얼 번호입니다.")
      return
    }
    const updated = [...serialsToAdd, cleaned]
    setSerialsToAdd(updated)
    setActionQty(updated.length)
    setInputSerial("")
  }

  const handleRemoveSerialTag = (index: number) => {
    const updated = serialsToAdd.filter((_, i) => i !== index)
    setSerialsToAdd(updated)
    setActionQty(updated.length)
  }

  const handleToggleSubtractSerial = (serialNo: string) => {
    let updated = []
    if (selectedSerialsToSubtract.includes(serialNo)) {
      updated = selectedSerialsToSubtract.filter(s => s !== serialNo)
    } else {
      updated = [...selectedSerialsToSubtract, serialNo]
    }
    setSelectedSerialsToSubtract(updated)
    setActionQty(updated.length)
  }

  const handleActionSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!scannedItem || !actionQty || !appUser?.company_code) return

    const qty = Number(actionQty)
    if (qty <= 0) {
      toast.error("수량은 1 이상이어야 합니다.")
      return
    }

    if (actionType === 'subtract' && qty > scannedItem.quantity) {
      toast.error(`현재 재고(${scannedItem.quantity})보다 많이 출고할 수 없습니다!`)
      return
    }

    setIsProcessing(true)

    try {
      const res = await apiFetch("/api/warehouse/barcode", {
        method: "POST",
        body: JSON.stringify({
          listId,
          scannedItem,
          actionType,
          qty,
          memo: memo.trim(),
          serialsToAdd,
          selectedSerialsToSubtract,
          userName: appUser.user_name || "Unknown"
        })
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || "API failed");
      }

      toast.success(`${scannedItem.item_name} ${actionType === 'add' ? '입고' : '출고'} 처리가 완료되었습니다.`)
      setTimeout(() => onClose(), 1000)
    } catch (error: any) {
      console.error(error)
      if (error.message === "INSUFFICIENT_STOCK") {
        toast.error("현재 재고보다 출고 수량이 많습니다.")
      } else {
        toast.error("처리 중 오류가 발생했습니다.")
      }
      setIsProcessing(false)
    }
  }

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!scanResult || !newItemName.trim() || !appUser?.company_code) return
    setIsProcessing(true)

    try {
      const qty = Number(newItemQty) || 0
      const res = await apiFetch("/api/inventory/items", {
        method: "POST",
        body: JSON.stringify({
          company_code: appUser.company_code,
          listId: listId,
          folderId: "unassigned",
          item_name: newItemName.trim(),
          sku_code: scanResult,
          quantity: qty,
          unit: "개",
          safety_stock: 10,
          status: calculateStatus(qty, 10)
        })
      });
      if (!res.ok) throw new Error("API failed");
      toast.success(`${newItemName} 자재가 새롭게 등록되었습니다!`)
      setTimeout(() => onClose(), 1000)
    } catch (error) {
      console.error(error)
      toast.error("등록 중 오류가 발생했습니다.")
      setIsProcessing(false)
    }
  }

  const resetState = () => {
    setScanResult(null)
    setScannedItem(null)
    setIsRegistering(false)
    setIsManualMode(false)
    setScannerKey(prev => prev + 1)
  }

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
    availableSerials,
    selectedSerialsToSubtract,
    serialsToAdd,
    inputSerial,
    setInputSerial,
    isMemoOpen,
    setIsMemoOpen,
    memo,
    setMemo,
    isProcessingRef,
    handleBarcodeScannedRef,
    handleScanProcess,
    handleManualSubmit,
    handleAddSerialTag,
    handleRemoveSerialTag,
    handleToggleSubtractSerial,
    handleActionSubmit,
    handleRegisterSubmit,
    resetState
  }
}
