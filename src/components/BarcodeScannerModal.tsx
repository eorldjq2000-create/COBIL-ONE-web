"use client"

import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode"
import { X, ScanLine, Keyboard, ArrowDownToLine, ArrowUpFromLine, MessageSquare, ChevronDown, ChevronUp, MapPin, Tag } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext";
import { useBarcodeScannerCamera } from "@/hooks/useBarcodeScannerCamera"
import { useScanResultHandler } from "@/hooks/useScanResultHandler"

interface BarcodeScannerModalProps {
  onClose: () => void
  listId: string
}

export default function BarcodeScannerModal({ onClose, listId }: BarcodeScannerModalProps) {
  const { t } = useLanguage();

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
    resetState
  } = useScanResultHandler({ listId, onClose })

  useBarcodeScannerCamera(isManualMode, scannerKey, (text) => handleBarcodeScannedRef.current(text))

  handleBarcodeScannedRef.current = (code: string) => {
    if (isProcessingRef.current) return
    isProcessingRef.current = true
    handleScanProcess(code)
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-neutral-900/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white dark:bg-neutral-900 w-full max-w-md rounded-3xl shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-200">
        
        <div className="flex items-center justify-between p-5 border-b border-neutral-200 dark:border-neutral-800">
          <h3 className="font-bold text-lg flex items-center gap-2">
            <ScanLine className="w-5 h-5 text-blue-600" />
            {t('스마트 스캐너')}</h3>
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
            <form onSubmit={handleRegisterSubmit} className="w-full flex flex-col gap-4 animate-in fade-in slide-in-from-bottom-4">
              <div className="text-center mb-2">
                <div className="bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400 p-2 rounded-xl mb-3 font-mono font-bold tracking-wider inline-block">
                  {scanResult}
                </div>
                <h4 className="text-xl font-bold text-neutral-900 dark:text-white">{t('새 자재 등록')}</h4>
                <p className="text-neutral-500 text-sm mt-1">{t('등록되지 않은 바코드입니다.')}<br/>{t('새 자재로 추가할까요?')}</p>
              </div>
              
              <div>
                <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('자재명')}</label>
                <input 
                  autoFocus
                  type="text" 
                  required
                  value={newItemName}
                  onChange={e => setNewItemName(e.target.value)}
                  placeholder={t('예) A4 용지 (1박스)')}
                  className="w-full p-3 border border-neutral-300 dark:border-neutral-700 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 rounded-xl bg-transparent outline-none transition-all"
                />
              </div>
              
              <div>
                <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('초기 수량')}</label>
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
                  onClick={resetState}
                  className="w-1/3 py-3.5 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl transition-colors"
                >
                  {t('취소')}</button>
                <button 
                  type="submit" 
                  disabled={!newItemName.trim() || isProcessing}
                  className="flex-1 py-3.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-xl transition-colors"
                >
                  {t('새 자재로 등록')}</button>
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
                      <span className="text-sm font-medium">{t('보관 위치')}</span>
                    </div>
                    <span className="font-semibold text-neutral-900 dark:text-white">{folderName}</span>
                  </div>
                  
                  <div className="flex justify-between items-center bg-white dark:bg-neutral-900 p-3 rounded-xl border border-neutral-100 dark:border-neutral-800">
                    <span className="text-sm font-medium text-neutral-500 ml-1">{t('현재 창고 재고')}</span>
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
                  onClick={() => { setActionType('add'); setActionQty(serialsToAdd.length); }}
                  className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg font-bold text-sm transition-all ${
                    actionType === 'add' 
                      ? 'bg-white dark:bg-neutral-700 text-blue-600 shadow-sm' 
                      : 'text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
                  }`}
                >
                  <ArrowDownToLine className="w-4 h-4" /> {t('입고 (+)')}</button>
                <button
                  type="button"
                  onClick={() => { setActionType('subtract'); setActionQty(selectedSerialsToSubtract.length); }}
                  className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg font-bold text-sm transition-all ${
                    actionType === 'subtract' 
                      ? 'bg-white dark:bg-neutral-700 text-red-600 shadow-sm' 
                      : 'text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
                  }`}
                >
                  <ArrowUpFromLine className="w-4 h-4" /> {t('출고 (-)')}</button>
              </div>

              {/* Serial Number Management Section */}
              <div className="border border-neutral-200 dark:border-neutral-700 rounded-2xl p-4 flex flex-col gap-3">
                <h5 className="font-bold text-sm flex items-center gap-2 text-neutral-800 dark:text-white">
                  <Tag className="w-4 h-4 text-blue-600" />
                  {t('일련번호(Serial) 관리')}</h5>

                {actionType === 'add' ? (
                  // Add Serials
                  <div className="flex flex-col gap-2">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={inputSerial}
                        onChange={e => setInputSerial(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), handleAddSerialTag())}
                        placeholder={t('시리얼 번호 스캔 또는 입력...')}
                        className="flex-1 p-2.5 text-sm border border-neutral-200 dark:border-neutral-700 focus:border-blue-500 rounded-xl bg-transparent outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleAddSerialTag}
                        className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-4 py-2 rounded-xl text-sm transition-colors"
                      >
                        {t('추가')}</button>
                    </div>

                    {/* Serial Tags Container */}
                    <div className="flex flex-wrap gap-1.5 mt-1 max-h-[100px] overflow-y-auto">
                      {serialsToAdd.length === 0 ? (
                        <span className="text-xs text-neutral-400 p-1">{t('입고할 품목의 시리얼 번호들을 순차 입력해 주세요.')}</span>
                      ) : (
                        serialsToAdd.map((s, idx) => (
                          <span key={s} className="bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 text-xs font-bold px-2 py-1 rounded-lg flex items-center gap-1">
                            {s}
                            <button type="button" onClick={() => handleRemoveSerialTag(idx)} className="text-blue-400 hover:text-blue-600 font-extrabold text-sm ml-0.5">×</button>
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                ) : (
                  // Subtract Serials (Select from active list)
                  <div className="flex flex-col gap-2">
                    <span className="text-xs text-neutral-500">{t('출고할 자재의 시리얼 번호를 선택해 주세요:')}</span>
                    <div className="max-h-[150px] overflow-y-auto border border-neutral-100 dark:border-neutral-800 rounded-xl divide-y divide-neutral-100 dark:divide-neutral-800">
                      {availableSerials.length === 0 ? (
                        <div className="p-4 text-center text-xs text-neutral-400">{t('보관 중인 시리얼 번호가 없습니다.')}</div>
                      ) : (
                        availableSerials.map(s => (
                          <label key={s.id} className="flex items-center gap-3 p-2.5 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 cursor-pointer transition-colors text-sm">
                            <input
                              type="checkbox"
                              checked={selectedSerialsToSubtract.includes(s.id)}
                              onChange={() => handleToggleSubtractSerial(s.id)}
                              className="rounded border-neutral-300 text-blue-600 focus:ring-blue-500"
                            />
                            <span className="font-mono font-medium text-neutral-700 dark:text-neutral-300">{s.serial_number}</span>
                          </label>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Quantity Output (Readonly / Controlled by serial count) */}
              <div>
                <label className="block text-sm font-bold text-neutral-700 dark:text-neutral-300 mb-2">
                  {actionType === 'add' ? '입고 수량 (자동 계산)' : '출고 수량 (자동 계산)'}
                </label>
                <input 
                  type="number" 
                  readOnly
                  required
                  value={actionQty}
                  className="w-full p-4 border-2 border-neutral-200 dark:border-neutral-700 rounded-xl bg-neutral-50 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 outline-none font-bold text-2xl text-center cursor-not-allowed"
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
                    <span className="text-sm font-medium">{t('메모 작성 (선택)')}</span>
                  </div>
                  {isMemoOpen ? <ChevronUp className="w-4 h-4 text-neutral-400" /> : <ChevronDown className="w-4 h-4 text-neutral-400" />}
                </button>
                {isMemoOpen && (
                  <div className="p-3 bg-white dark:bg-neutral-900 border-t border-neutral-200 dark:border-neutral-700 animate-in slide-in-from-top-2 duration-200">
                    <input
                      type="text"
                      value={memo}
                      onChange={e => setMemo(e.target.value)}
                      placeholder={t('사유나 출고 대상을 적어주세요 (예: 영업팀 요청)')}
                      className="w-full p-2.5 text-sm border border-neutral-200 dark:border-neutral-700 focus:border-blue-500 rounded-lg outline-none bg-transparent"
                    />
                  </div>
                )}
              </div>
              
              <div className="flex gap-2 mt-2">
                <button 
                  type="button"
                  onClick={resetState}
                  className="w-1/3 py-4 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl transition-colors"
                >
                  {t('취소')}</button>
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
              <p className="text-neutral-500 text-sm">{t('정보를 불러오는 중...')}</p>
            </div>
          ) : isManualMode ? (
            <form onSubmit={handleManualSubmit} className="w-full flex flex-col gap-4">
              <div className="text-center mb-4">
                <div className="mx-auto w-12 h-12 bg-neutral-100 dark:bg-neutral-800 rounded-full flex items-center justify-center mb-2">
                  <Keyboard className="w-6 h-6 text-neutral-500" />
                </div>
                <h4 className="font-bold text-lg mb-1">{t('수동 번호 입력')}</h4>
                <p className="text-neutral-500 text-sm">{t('바코드/QR이 인식되지 않으면 번호를 직접 입력하세요.')}</p>
              </div>
              <input 
                autoFocus
                type="text" 
                value={manualInput}
                onChange={e => setManualInput(e.target.value)}
                placeholder={t('바코드 번호를 입력하세요')}
                className="w-full p-4 text-center font-mono text-lg border-2 border-neutral-300 dark:border-neutral-700 focus:border-blue-500 dark:focus:border-blue-500 rounded-xl bg-transparent outline-none transition-colors"
              />
              <button 
                type="submit" 
                disabled={!manualInput.trim()}
                className="w-full py-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-xl transition-colors shadow-lg shadow-blue-500/20"
              >
                {t('자재 조회하기')}</button>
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
              {t('카메라가 안 되나요? 수동으로 입력하기')}</button>
          </div>
        )}
      </div>
    </div>
  )
}
