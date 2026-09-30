"use client"

import React from "react"
import { X, ScanLine } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { useBarcodeScannerCamera } from "@/hooks/useBarcodeScannerCamera"
import { useScanResultHandler } from "@/hooks/useScanResultHandler"
import BarcodeRegisterForm from "./barcode-scanner/BarcodeRegisterForm"
import BarcodeActionForm from "./barcode-scanner/BarcodeActionForm"
import BarcodeManualInputForm from "./barcode-scanner/BarcodeManualInputForm"
import ModalPortal from '@/components/common/ModalPortal';

interface BarcodeScannerModalProps {
  onClose: () => void
  listId: string
}

export default function BarcodeScannerModal({ onClose, listId }: BarcodeScannerModalProps) {
  const { t } = useLanguage()

  const {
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
    resetState,
  } = useScanResultHandler({ listId, onClose })

  useBarcodeScannerCamera(isManualMode, scannerKey, (text) => handleBarcodeScannedRef.current(text))

  handleBarcodeScannedRef.current = (code: string) => {
    if (isProcessingRef.current) return
    isProcessingRef.current = true
    handleScanProcess(code)
  }

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-neutral-900/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white dark:bg-neutral-900 w-full max-w-md rounded-3xl shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-200">
        
        <div className="flex items-center justify-between p-5 border-b border-neutral-200 dark:border-neutral-800">
          <h3 className="font-bold text-lg flex items-center gap-2">
            <ScanLine className="w-5 h-5 text-blue-600" />
            {t('스마트 스캐너')}
          </h3>
          <button onClick={onClose} className="p-2 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 flex-1 flex flex-col items-center justify-center min-h-[300px] overflow-y-auto max-h-[80vh]">
          {isProcessing ? (
            <div className="flex flex-col items-center gap-4 text-neutral-500">
              <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
              <p className="font-medium animate-pulse">{t('데이터를 처리중입니다...')}</p>
            </div>
          ) : isRegistering ? (
            <BarcodeRegisterForm
              scanResult={scanResult || ""}
              newItemName={newItemName}
              setNewItemName={setNewItemName}
              newItemQty={newItemQty}
              setNewItemQty={setNewItemQty}
              isProcessing={isProcessing}
              resetState={resetState}
              handleRegisterSubmit={handleRegisterSubmit}
            />
          ) : scannedItem ? (
            <BarcodeActionForm
              scanResult={scanResult || ""}
              scannedItem={scannedItem}
              folderName={folderName}
              actionType={actionType}
              setActionType={setActionType}
              actionQty={actionQty}
              setActionQty={setActionQty}
              availableSerials={availableSerials}
              selectedSerialsToSubtract={selectedSerialsToSubtract}
              serialsToAdd={serialsToAdd}
              inputSerial={inputSerial}
              setInputSerial={setInputSerial}
              isMemoOpen={isMemoOpen}
              setIsMemoOpen={setIsMemoOpen}
              memo={memo}
              setMemo={setMemo}
              isProcessing={isProcessing}
              handleAddSerialTag={handleAddSerialTag}
              handleRemoveSerialTag={handleRemoveSerialTag}
              handleToggleSubtractSerial={handleToggleSubtractSerial}
              handleActionSubmit={handleActionSubmit}
              resetState={resetState}
            />
          ) : scanResult ? (
            <div className="text-center w-full">
              <div className="bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 p-4 rounded-xl mb-4 font-mono font-bold text-xl tracking-wider">
                {scanResult}
              </div>
              <p className="text-neutral-500 text-sm">{t('정보를 불러오는 중...')}</p>
            </div>
          ) : isManualMode ? (
            <BarcodeManualInputForm
              manualInput={manualInput}
              setManualInput={setManualInput}
              handleManualSubmit={handleManualSubmit}
            />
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
              {t('카메라가 안 되나요? 수동으로 입력하기')}
            </button>
          </div>
        )}
      </div>
    </div>
    </ModalPortal>
  )
}
