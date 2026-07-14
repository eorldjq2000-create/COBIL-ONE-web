"use client"

import { useEffect, useRef, useState } from "react"
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode"
import { X, ScanLine, Keyboard, ArrowDownToLine, ArrowUpFromLine, MessageSquare, ChevronDown, ChevronUp, MapPin } from "lucide-react"
import { collection, query, where, getDocs, getDoc, runTransaction, doc, addDoc, serverTimestamp } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { toast } from "sonner"
import { useAuth } from "@/contexts/AuthContext"

interface BarcodeScannerModalProps {
  onClose: () => void
  listId: string
}

export default function BarcodeScannerModal({ onClose, listId }: BarcodeScannerModalProps) {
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
  
  // Memo State
  const [isMemoOpen, setIsMemoOpen] = useState(false)
  const [memo, setMemo] = useState("")
  
  const isProcessingRef = useRef(false)
  const { appUser } = useAuth()

  useEffect(() => {
    if (!isManualMode) {
      const timer = setTimeout(() => {
        try {
            const html5QrCode = new Html5Qrcode("reader", {
              formatsToSupport: [
                Html5QrcodeSupportedFormats.EAN_13,
                Html5QrcodeSupportedFormats.EAN_8,
                Html5QrcodeSupportedFormats.UPC_A,
                Html5QrcodeSupportedFormats.UPC_E,
                Html5QrcodeSupportedFormats.CODE_128,
                Html5QrcodeSupportedFormats.CODE_39,
                Html5QrcodeSupportedFormats.QR_CODE
              ],
              verbose: false
            } as any)
          
          html5QrCode.start(
            { facingMode: "environment" },
            { fps: 10, qrbox: { width: 250, height: 250 } },
            (decodedText) => {
              if (isProcessingRef.current) return
              isProcessingRef.current = true
              
              setScanResult(decodedText)
              if (html5QrCode.isScanning) {
                html5QrCode.stop().catch(console.error)
              }
              handleScanProcess(decodedText)
            },
            (error) => {}
          ).catch((error) => {
            console.error("Scanner start error:", error)
            setIsManualMode(true)
            toast.error("카메라 접근에 실패했습니다. 수동 입력을 사용해주세요.")
          })

          return () => {
            if (html5QrCode.isScanning) {
              html5QrCode.stop().then(() => html5QrCode.clear()).catch(console.error)
            } else {
              try { html5QrCode.clear() } catch(e) {}
            }
          }
        } catch (error) {
          console.error("Scanner init error:", error)
          setIsManualMode(true)
          toast.error("카메라 접근에 실패했습니다. 수동 입력을 사용해주세요.")
        }
      }, 100)
      
      return () => clearTimeout(timer)
    }
  }, [isManualMode, listId, scannerKey])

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

      // Found the item
      const itemDoc = querySnapshot.docs[0]
      const itemData = itemDoc.data()
      
      // Fetch Folder Name for Location
      let fName = "위치 미지정"
      if (itemData.folder_id && itemData.folder_id !== "unassigned") {
        const folderRef = doc(db, "Companies", appUser.company_code, "Lists", listId, "Folders", itemData.folder_id)
        const folderSnap = await getDoc(folderRef)
        if (folderSnap.exists()) {
          fName = folderSnap.data().folder_name
        }
      }
      
      setFolderName(fName)
      setScannedItem({ id: itemDoc.id, ...itemData })
      setScanResult(code)
      setActionQty(1)
      setActionType('add')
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
      const itemRef = doc(db, "Companies", appUser.company_code, "Lists", listId, "Items", scannedItem.id)
      
      await runTransaction(db, async (transaction) => {
        const snap = await transaction.get(itemRef)
        if (!snap.exists()) throw "Document missing"
        
        const currentQty = snap.data().quantity
        const currentSafety = snap.data().safety_stock
        
        // Validation inside transaction
        if (actionType === 'subtract' && qty > currentQty) {
          throw new Error("INSUFFICIENT_STOCK")
        }
        
        const newQty = actionType === 'add' ? currentQty + qty : currentQty - qty
        
        transaction.update(itemRef, {
          quantity: newQty,
          status: calculateStatus(newQty, currentSafety),
          updated_at: serverTimestamp()
        })
        
        // Log transaction
        const txRef = doc(collection(db, "Companies", appUser.company_code, "Inventory_Transactions"))
        transaction.set(txRef, {
          company_code: appUser.company_code,
          item_id: scannedItem.id,
          item_name: scannedItem.item_name,
          list_id: listId,
          type: actionType === 'add' ? 'IN' : 'OUT',
          quantity: qty,
          previous_quantity: currentQty,
          new_quantity: newQty,
          created_at: serverTimestamp(),
          created_by: appUser.uid,
          user_name: appUser.user_name || "Unknown",
          memo: memo.trim() || null
        })
      })
      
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
      await addDoc(collection(db, "Companies", appUser.company_code, "Lists", listId, "Items"), {
        company_code: appUser.company_code,
        folder_id: "unassigned",
        item_name: newItemName.trim(),
        sku_code: scanResult,
        quantity: qty,
        unit: "개",
        safety_stock: 10,
        status: calculateStatus(qty, 10),
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
        created_by: appUser.uid
      })
      toast.success(`${newItemName} 자재가 새롭게 등록되었습니다!`)
      setTimeout(() => onClose(), 1000)
    } catch (error) {
      console.error(error)
      toast.error("등록 중 오류가 발생했습니다.")
      setIsProcessing(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-neutral-900/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white dark:bg-neutral-900 w-full max-w-md rounded-3xl shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-200">
        
        <div className="flex items-center justify-between p-5 border-b border-neutral-200 dark:border-neutral-800">
          <h3 className="font-bold text-lg flex items-center gap-2">
            <ScanLine className="w-5 h-5 text-blue-600" />
            스마트 스캐너
          </h3>
          <button onClick={onClose} className="p-2 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 flex-1 flex flex-col items-center justify-center min-h-[300px]">
          {isProcessing ? (
            <div className="flex flex-col items-center gap-4 text-neutral-500">
              <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
              <p className="font-medium animate-pulse">데이터를 처리중입니다...</p>
            </div>
          ) : isRegistering ? (
            <form onSubmit={handleRegisterSubmit} className="w-full flex flex-col gap-4 animate-in fade-in slide-in-from-bottom-4">
              <div className="text-center mb-2">
                <div className="bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400 p-2 rounded-xl mb-3 font-mono font-bold tracking-wider inline-block">
                  {scanResult}
                </div>
                <h4 className="text-xl font-bold text-neutral-900 dark:text-white">새 자재 등록</h4>
                <p className="text-neutral-500 text-sm mt-1">등록되지 않은 바코드입니다.<br/>새 자재로 추가할까요?</p>
              </div>
              
              <div>
                <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">자재명</label>
                <input 
                  autoFocus
                  type="text" 
                  required
                  value={newItemName}
                  onChange={e => setNewItemName(e.target.value)}
                  placeholder="예) A4 용지 (1박스)"
                  className="w-full p-3 border border-neutral-300 dark:border-neutral-700 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 rounded-xl bg-transparent outline-none transition-all"
                />
              </div>
              
              <div>
                <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">초기 수량</label>
                <input 
                  type="number" 
                  required
                  min={1}
                  value={newItemQty}
                  onChange={e => setNewItemQty(e.target.value === "" ? "" : Number(e.target.value))}
                  className="w-full p-3 border border-neutral-300 dark:border-neutral-700 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 rounded-xl bg-transparent outline-none transition-all font-bold"
                />
              </div>
              
              <div className="flex gap-2 mt-4">
                <button 
                  type="button"
                  onClick={() => { setIsRegistering(false); setScanResult(null); setScannerKey(prev => prev + 1); }}
                  className="w-1/3 py-3.5 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl transition-colors"
                >
                  취소
                </button>
                <button 
                  type="submit" 
                  disabled={!newItemName.trim() || isProcessing}
                  className="flex-1 py-3.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-xl transition-colors"
                >
                  새 자재로 등록
                </button>
              </div>
            </form>
          ) : scannedItem ? (
            <form onSubmit={handleActionSubmit} className="w-full flex flex-col gap-5 animate-in fade-in slide-in-from-bottom-4">
              
              {/* Item Info Card */}
              <div className="bg-neutral-50 dark:bg-neutral-800/50 rounded-2xl p-5 border border-neutral-200 dark:border-neutral-700">
                <div className="text-xs font-mono text-neutral-500 mb-1">{scanResult}</div>
                <h4 className="text-xl font-bold text-neutral-900 dark:text-white mb-4 leading-tight">{scannedItem.item_name}</h4>
                
                <div className="flex flex-col gap-3">
                  <div className="flex justify-between items-center bg-white dark:bg-neutral-900 p-3 rounded-xl border border-neutral-100 dark:border-neutral-800">
                    <div className="flex items-center gap-2 text-neutral-500">
                      <MapPin className="w-4 h-4" />
                      <span className="text-sm font-medium">보관 위치</span>
                    </div>
                    <span className="font-semibold text-neutral-900 dark:text-white">{folderName}</span>
                  </div>
                  
                  <div className="flex justify-between items-center bg-white dark:bg-neutral-900 p-3 rounded-xl border border-neutral-100 dark:border-neutral-800">
                    <span className="text-sm font-medium text-neutral-500 ml-1">현재 창고 재고</span>
                    <span className="font-bold text-xl text-blue-600 dark:text-blue-400">
                      {scannedItem.quantity} <span className="text-sm font-normal text-neutral-500">{scannedItem.unit}</span>
                    </span>
                  </div>
                </div>
              </div>

              {/* Action Tabs */}
              <div className="flex p-1 bg-neutral-100 dark:bg-neutral-800 rounded-xl">
                <button
                  type="button"
                  onClick={() => setActionType('add')}
                  className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg font-bold text-sm transition-all ${
                    actionType === 'add' 
                      ? 'bg-white dark:bg-neutral-700 text-blue-600 shadow-sm' 
                      : 'text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
                  }`}
                >
                  <ArrowDownToLine className="w-4 h-4" /> 입고 (+)
                </button>
                <button
                  type="button"
                  onClick={() => setActionType('subtract')}
                  className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg font-bold text-sm transition-all ${
                    actionType === 'subtract' 
                      ? 'bg-white dark:bg-neutral-700 text-red-600 shadow-sm' 
                      : 'text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
                  }`}
                >
                  <ArrowUpFromLine className="w-4 h-4" /> 출고 (-)
                </button>
              </div>

              {/* Quantity Input */}
              <div>
                <label className="block text-sm font-bold text-neutral-700 dark:text-neutral-300 mb-2">
                  {actionType === 'add' ? '추가할(입고) 수량' : '뺄(출고) 수량'}
                </label>
                <input 
                  autoFocus
                  type="number" 
                  required
                  min={1}
                  value={actionQty}
                  onChange={e => setActionQty(e.target.value === "" ? "" : Number(e.target.value))}
                  className="w-full p-4 border-2 border-neutral-200 dark:border-neutral-700 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/20 rounded-xl bg-transparent outline-none transition-all font-bold text-2xl text-center"
                />
              </div>

              {/* Optional Memo Accordion */}
              <div className="border border-neutral-200 dark:border-neutral-700 rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setIsMemoOpen(!isMemoOpen)}
                  className="w-full flex items-center justify-between p-3 bg-neutral-50 dark:bg-neutral-800/50 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
                >
                  <div className="flex items-center gap-2 text-neutral-600 dark:text-neutral-400">
                    <MessageSquare className="w-4 h-4" />
                    <span className="text-sm font-medium">메모 작성 (선택)</span>
                  </div>
                  {isMemoOpen ? <ChevronUp className="w-4 h-4 text-neutral-400" /> : <ChevronDown className="w-4 h-4 text-neutral-400" />}
                </button>
                {isMemoOpen && (
                  <div className="p-3 bg-white dark:bg-neutral-900 border-t border-neutral-200 dark:border-neutral-700 animate-in slide-in-from-top-2 duration-200">
                    <input
                      type="text"
                      value={memo}
                      onChange={e => setMemo(e.target.value)}
                      placeholder="사유나 출고 대상을 적어주세요 (예: 영업팀 요청)"
                      className="w-full p-2.5 text-sm border border-neutral-200 dark:border-neutral-700 focus:border-blue-500 rounded-lg outline-none bg-transparent"
                    />
                  </div>
                )}
              </div>
              
              <div className="flex gap-2 mt-2">
                <button 
                  type="button"
                  onClick={() => { setScannedItem(null); setScanResult(null); setScannerKey(prev => prev + 1); setMemo(""); }}
                  className="w-1/3 py-4 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl transition-colors"
                >
                  취소
                </button>
                <button 
                  type="submit" 
                  disabled={!actionQty || isProcessing}
                  className={`flex-1 py-4 text-white font-bold rounded-xl transition-colors disabled:opacity-50 shadow-lg ${
                    actionType === 'add' 
                      ? 'bg-blue-600 hover:bg-blue-700 shadow-blue-500/20' 
                      : 'bg-red-600 hover:bg-red-700 shadow-red-500/20'
                  }`}
                >
                  {actionType === 'add' ? '입고 처리하기' : '출고 처리하기'}
                </button>
              </div>
            </form>
          ) : scanResult ? (
            <div className="text-center w-full">
              <div className="bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 p-4 rounded-xl mb-4 font-mono font-bold text-xl tracking-wider">
                {scanResult}
              </div>
              <p className="text-neutral-500 text-sm">정보를 불러오는 중...</p>
            </div>
          ) : isManualMode ? (
            <form onSubmit={handleManualSubmit} className="w-full flex flex-col gap-4">
              <div className="text-center mb-4">
                <div className="mx-auto w-12 h-12 bg-neutral-100 dark:bg-neutral-800 rounded-full flex items-center justify-center mb-2">
                  <Keyboard className="w-6 h-6 text-neutral-500" />
                </div>
                <h4 className="font-bold text-lg mb-1">수동 번호 입력</h4>
                <p className="text-neutral-500 text-sm">바코드/QR이 인식되지 않으면 번호를 직접 입력하세요.</p>
              </div>
              <input 
                autoFocus
                type="text" 
                value={manualInput}
                onChange={e => setManualInput(e.target.value)}
                placeholder="바코드 번호를 입력하세요"
                className="w-full p-4 text-center font-mono text-lg border-2 border-neutral-300 dark:border-neutral-700 focus:border-blue-500 dark:focus:border-blue-500 rounded-xl bg-transparent outline-none transition-colors"
              />
              <button 
                type="submit" 
                disabled={!manualInput.trim()}
                className="w-full py-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-xl transition-colors shadow-lg shadow-blue-500/20"
              >
                자재 조회하기
              </button>
            </form>
          ) : (
            <div className="w-full overflow-hidden rounded-2xl border-4 border-neutral-100 dark:border-neutral-800 relative bg-black shadow-inner">
              {/* html5-qrcode targets this div */}
              <div id="reader" className="w-full text-center"></div>
            </div>
          )}
        </div>

        {!isProcessing && !scanResult && !isManualMode && !isRegistering && !scannedItem && (
          <div className="p-5 bg-neutral-50 dark:bg-neutral-950 border-t border-neutral-200 dark:border-neutral-800 text-center">
            <button 
              onClick={() => setIsManualMode(true)}
              className="text-sm font-medium text-neutral-500 hover:text-neutral-900 dark:hover:text-white transition-colors"
            >
              카메라가 안 되나요? 수동으로 입력하기
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
