"use client"

import { useEffect, useRef, useState } from "react"
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode"
import { X, ScanLine, Keyboard } from "lucide-react"
import { collection, query, where, getDocs, runTransaction, doc, addDoc, serverTimestamp } from "firebase/firestore"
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
  const [addingItem, setAddingItem] = useState<any | null>(null)
  const [addQty, setAddQty] = useState<number | "">(1)
  
  const isProcessingRef = useRef(false)
  const { appUser } = useAuth()

  // fallback logic implementation
  useEffect(() => {
    // If not manual mode, try to initialize scanner
    if (!isManualMode) {
      // Small timeout to ensure DOM element exists before initializing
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
            { facingMode: "environment" }, // Prefer rear camera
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
            (error) => {
              // Ignore typical scan errors (like not finding a barcode yet)
            }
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
          // Fallback to manual mode if camera fails (e.g. permission denied)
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
    if (!code) return
    setIsProcessing(true)
    
    try {
      const itemsRef = collection(db, "Lists", listId, "Items")
      const q = query(itemsRef, where("sku_code", "==", code))
      const querySnapshot = await getDocs(q)
      
      if (querySnapshot.empty) {
        toast.info(`새로운 바코드입니다. 자재를 등록해주세요.`)
        setScanResult(code)
        setIsRegistering(true)
        setIsProcessing(false)
        isProcessingRef.current = false // Allow processing for the register submit
        return
      }

      // Found the item, prompt for quantity
      const itemDoc = querySnapshot.docs[0]
      setAddingItem({ id: itemDoc.id, ...itemDoc.data() })
      setScanResult(code)
      setAddQty(1)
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

  const handleAddQtySubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!addingItem || !addQty) return
    setIsProcessing(true)
    
    try {
      const itemRef = doc(db, "Lists", listId, "Items", addingItem.id)
      const qtyToAdd = Number(addQty)
      
      await runTransaction(db, async (transaction) => {
        const snap = await transaction.get(itemRef)
        if (!snap.exists()) throw "Document missing"
        
        const currentQty = snap.data().quantity
        const currentSafety = snap.data().safety_stock
        const newQty = currentQty + qtyToAdd
        
        transaction.update(itemRef, {
          quantity: newQty,
          status: calculateStatus(newQty, currentSafety),
          updated_at: serverTimestamp()
        })
      })
      
      toast.success(`${addingItem.item_name} 수량이 ${qtyToAdd}개 추가되었습니다.`)
      setTimeout(() => onClose(), 1000)
    } catch (error) {
      console.error(error)
      toast.error("수량 추가 중 오류가 발생했습니다.")
      setIsProcessing(false)
    }
  }

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!scanResult || !newItemName.trim()) return
    setIsProcessing(true)

    try {
      const qty = Number(newItemQty) || 0
      await addDoc(collection(db, "Lists", listId, "Items"), {
        company_code: appUser?.company_code || null,
        folder_id: "unassigned",
        item_name: newItemName.trim(),
        sku_code: scanResult,
        quantity: qty,
        unit: "개",
        safety_stock: 10,
        status: calculateStatus(qty, 10),
        updated_at: serverTimestamp()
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white dark:bg-neutral-900 w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-200">
        
        <div className="flex items-center justify-between p-4 border-b border-neutral-200 dark:border-neutral-800">
          <h3 className="font-bold text-lg flex items-center gap-2">
            <ScanLine className="w-5 h-5 text-blue-500" />
            바코드 / QR 스캔
          </h3>
          <button onClick={onClose} className="p-2 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 flex-1 flex flex-col items-center justify-center min-h-[300px]">
          {isProcessing ? (
            <div className="flex flex-col items-center gap-4 text-neutral-500">
              <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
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
          ) : addingItem ? (
            <form onSubmit={handleAddQtySubmit} className="w-full flex flex-col gap-4 animate-in fade-in slide-in-from-bottom-4">
              <div className="text-center mb-2">
                <div className="bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 p-2 rounded-xl mb-3 font-mono font-bold tracking-wider inline-block">
                  {scanResult}
                </div>
                <h4 className="text-xl font-bold text-neutral-900 dark:text-white">{addingItem.item_name}</h4>
                <p className="text-neutral-500 text-sm mt-1">이미 등록된 자재입니다.<br/>추가할 수량을 입력해주세요.</p>
              </div>
              
              <div className="bg-neutral-50 dark:bg-neutral-800/50 p-4 rounded-xl mb-2 flex justify-between items-center border border-neutral-200 dark:border-neutral-700">
                <span className="text-neutral-500 font-medium">현재 재고</span>
                <span className="font-bold text-lg">{addingItem.quantity} <span className="text-sm font-normal text-neutral-500">{addingItem.unit}</span></span>
              </div>
              
              <div>
                <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">추가할 수량</label>
                <input 
                  autoFocus
                  type="number" 
                  required
                  min={1}
                  value={addQty}
                  onChange={e => setAddQty(e.target.value === "" ? "" : Number(e.target.value))}
                  className="w-full p-3 border border-neutral-300 dark:border-neutral-700 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 rounded-xl bg-transparent outline-none transition-all font-bold text-lg"
                />
              </div>
              
              <div className="flex gap-2 mt-4">
                <button 
                  type="button"
                  onClick={() => { setAddingItem(null); setScanResult(null); setScannerKey(prev => prev + 1); }}
                  className="w-1/3 py-3.5 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl transition-colors"
                >
                  취소
                </button>
                <button 
                  type="submit" 
                  disabled={!addQty || isProcessing}
                  className="flex-1 py-3.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-xl transition-colors"
                >
                  수량 추가하기
                </button>
              </div>
            </form>
          ) : scanResult ? (
            <div className="text-center w-full">
              <div className="bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 p-4 rounded-xl mb-4 font-mono font-bold text-xl tracking-wider">
                {scanResult}
              </div>
              <p className="text-neutral-500 text-sm">확인 중...</p>
            </div>
          ) : isManualMode ? (
            <form onSubmit={handleManualSubmit} className="w-full flex flex-col gap-4">
              <div className="text-center mb-4">
                <div className="mx-auto w-12 h-12 bg-neutral-100 dark:bg-neutral-800 rounded-full flex items-center justify-center mb-2">
                  <Keyboard className="w-6 h-6 text-neutral-500" />
                </div>
                <p className="text-neutral-500 text-sm">카메라를 사용할 수 없어 수동 입력 모드로 전환되었습니다.</p>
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
                className="w-full py-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-xl transition-colors"
              >
                조회 및 수량 증가
              </button>
            </form>
          ) : (
            <div className="w-full overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800 relative bg-black">
              {/* html5-qrcode targets this div */}
              <div id="reader" className="w-full text-center"></div>
            </div>
          )}
        </div>

        {!isProcessing && !scanResult && !isManualMode && !isRegistering && !addingItem && (
          <div className="p-4 bg-neutral-50 dark:bg-neutral-950 border-t border-neutral-200 dark:border-neutral-800 text-center">
            <button 
              onClick={() => setIsManualMode(true)}
              className="text-sm text-neutral-500 hover:text-neutral-900 dark:hover:text-white underline underline-offset-4"
            >
              카메라가 안 되나요? 수동으로 입력하기
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
