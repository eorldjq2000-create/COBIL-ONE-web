import React, { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { X, Printer, FileText, Scan, Camera, CheckCircle2, AlertTriangle, Volume2, Download } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { ShipmentTracker } from '@/components/dashboard/ShipmentTracker';
import { toast } from 'sonner';
import { exportElementToPdf } from '@/lib/pdf/exportElementToPdf';
import { toKstDateString } from '@/lib/kst';
import { Shipment } from './types';
import ModalPortal from '@/components/common/ModalPortal';
import DocumentCompanyHeader from '@/components/documents/DocumentCompanyHeader';
import { SalesReturnModal } from './SalesReturnModal';
import { SalesReturnHistory } from './SalesReturnHistory';
import { hasPermission } from '@/utils/permissions/clientPermissions';

type ShipmentWithReturn = Shipment & { return_status?: 'PARTIAL' | 'FULL' | string; supply_amount?: number };

const RETURN_BTN_CLS = [
  'px-2.5 py-1.5 rounded-xl border border-rose-200 dark:border-rose-900/50',
  'bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-600 hover:text-white',
  'text-rose-700 dark:text-rose-300 text-xs font-bold transition-all shadow-sm',
].join(' ');

interface ShipmentsTableProps {
  shipments: Shipment[];
  loading: boolean;
}

export function ShipmentsTable({ shipments, loading }: ShipmentsTableProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const router = useRouter();
  const [selectedShipment, setSelectedShipment] = useState<Shipment | null>(null);
  const [returnShipment, setReturnShipment] = useState<Shipment | null>(null);
  const canWriteSales = hasPermission(appUser, 'canWriteSales');
  const [deliveryNoteShipment, setDeliveryNoteShipment] = useState<any | null>(null);
  const deliveryNotePrintRef = useRef<HTMLDivElement | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const handleExportDeliveryNotePdf = async () => {
    if (!deliveryNotePrintRef.current || !deliveryNoteShipment || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const client = deliveryNoteShipment.client_name || '거래처';
      const shippedDate = deliveryNoteShipment.shipped_at?.seconds
        ? toKstDateString(new Date(deliveryNoteShipment.shipped_at.seconds * 1000))
        : toKstDateString();
      const fileName = `거래명세표_${client}_${shippedDate}`;
      await exportElementToPdf(deliveryNotePrintRef.current, fileName);
    } catch (err) {
      console.error('Delivery note PDF export error:', err);
      toast.error(t('PDF 저장에 실패했습니다.'));
    } finally {
      setIsExportingPdf(false);
    }
  };

  // Barcode Inspection State
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [inspectingShipment, setInspectingShipment] = useState<any | null>(null);
  const [scannedItems, setScannedItems] = useState<{ [itemId: string]: number }>({});
  const [lastScannedCode, setLastScannedCode] = useState<string>('');
  const [scanStatusMessage, setScanStatusMessage] = useState<{ text: string; type: 'success' | 'error' | 'idle' }>({
    text: '바코드 또는 QR코드를 카메라에 비춰주세요.',
    type: 'idle'
  });
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Beep Audio Feedback via Web Audio API
  const playBeep = (isSuccess: boolean) => {
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = isSuccess ? 'sine' : 'sawtooth';
      osc.frequency.setValueAtTime(isSuccess ? 880 : 220, audioCtx.currentTime); // A5 high note vs A3 low buzz
      gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + (isSuccess ? 0.15 : 0.4));
    } catch (e) {
      console.warn("Audio Context not allowed:", e);
    }
  };

  // Camera start/stop lifecycle
  useEffect(() => {
    if (isScannerOpen) {
      navigator.mediaDevices?.getUserMedia({ video: { facingMode: 'environment' } })
        .then((stream) => {
          streamRef.current = stream;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
          }
        })
        .catch((err) => {
          console.error("Camera access failed:", err);
          toast.error("카메라를 켤 수 없습니다. 권한을 확인해주세요.");
        });
    } else {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
        streamRef.current = null;
      }
    }
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
      }
    };
  }, [isScannerOpen]);

  const handleSimulateScan = (code: string) => {
    if (!inspectingShipment || !inspectingShipment.items) return;
    const cleanCode = code.trim().toLowerCase();
    setLastScannedCode(code);

    const matchedItem = inspectingShipment.items.find(
      (it: any) =>
        (it.item_id && it.item_id.toLowerCase().includes(cleanCode)) ||
        (it.item_name && it.item_name.toLowerCase().includes(cleanCode)) ||
        (it.spec && it.spec.toLowerCase().includes(cleanCode))
    );

    if (matchedItem) {
      const currentCount = scannedItems[matchedItem.item_id] || 0;
      const targetQty = Number(matchedItem.qty) || Number(matchedItem.quantity) || 1;

      if (currentCount >= targetQty) {
        playBeep(false);
        setScanStatusMessage({
          text: `[${matchedItem.item_name}] 이미 출하 수량(${targetQty}개)을 모두 검수 완료했습니다!`,
          type: 'error'
        });
      } else {
        playBeep(true);
        setScannedItems(prev => ({ ...prev, [matchedItem.item_id]: currentCount + 1 }));
        setScanStatusMessage({
          text: `[${matchedItem.item_name}] 검수 확인 (+1개) ➔ (${currentCount + 1}/${targetQty}개)`,
          type: 'success'
        });
        toast.success(`[${matchedItem.item_name}] 1개 검수 확인`);
      }
    } else {
      playBeep(false);
      setScanStatusMessage({
        text: `오출하 경고! [${code}] 는 본 출하 건의 품목 목록에 없습니다.`,
        type: 'error'
      });
      toast.error(`오출하 경고: ${code}`);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-[24px] border border-slate-100 dark:border-slate-800 p-6 shadow-sm">
      <h2 className="text-lg font-black text-slate-800 dark:text-white mb-4">
        {t('실시간 출하 및 배송 지시 대장')}
      </h2>
      {loading ? (
        <div className="text-center py-12 text-slate-400">{t('출하 대장을 로딩 중입니다...')}</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-600 dark:text-slate-300">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800 text-slate-400 font-semibold text-xs">
                <th className="px-6 py-4">{t('출하 송장 ID')}</th>
                <th className="px-6 py-4">{t('수주서 번호')}</th>
                <th className="px-6 py-4">{t('거래처')}</th>
                <th className="px-6 py-4">{t('배송 택배사')}</th>
                <th className="px-6 py-4">{t('운송장 번호')}</th>
                <th className="px-6 py-4">{t('현재 상태')}</th>
                <th className="px-6 py-4 text-right">{t('거래명세서')}</th>
              </tr>
            </thead>
            <tbody>
              {shipments.map((s) => {
                const currentStatus = s.status || s.status_history?.[s.status_history.length - 1]?.status || 'READY';
                return (
                  <tr
                    key={s.id}
                    className="border-b border-slate-50 dark:border-slate-800 hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <td
                      onClick={() => setSelectedShipment(s)}
                      className="px-6 py-4 font-mono font-semibold text-blue-600 dark:text-blue-400 cursor-pointer hover:underline"
                    >
                      {s.shipment_no || (s.id ? s.id.slice(0, 8).toUpperCase() : '-')}
                    </td>
                    <td className="px-6 py-4 font-mono text-xs">{s.sales_order_no || s.order_number || s.sales_order_id || '-'}</td>
                    <td className="px-6 py-4 font-semibold text-xs">{s.client_name || '-'}</td>
                    <td className="px-6 py-4 text-xs">{s.carrier_name || s.carrier || 'CJ대한통운'}</td>
                    <td className="px-6 py-4 font-mono text-xs">{s.tracking_number || s.invoice_no || '-'}</td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`px-2.5 py-1 text-xs font-semibold rounded-full border ${
                            currentStatus === 'DELIVERED' || currentStatus === 'SHIPPED'
                              ? 'bg-emerald-50 text-emerald-600 border-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-400'
                              : currentStatus === 'PARTIAL_SHIPPED'
                              ? 'bg-amber-50 text-amber-600 border-amber-100 dark:bg-amber-500/10 dark:text-amber-400'
                              : 'bg-indigo-50 text-indigo-600 border-indigo-100 dark:bg-indigo-500/10 dark:text-indigo-400'
                          }`}
                        >
                          {currentStatus === 'DELIVERED' || currentStatus === 'SHIPPED'
                            ? t('출하완료')
                            : currentStatus === 'PARTIAL_SHIPPED' ? t('부분출하') : t('출하준비')}
                        </span>
                        {(s as ShipmentWithReturn).return_status === 'PARTIAL' && (
                          <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-rose-50 text-rose-600 border border-rose-200">
                            {t('부분반품')}
                          </span>
                        )}
                        {(s as ShipmentWithReturn).return_status === 'FULL' && (
                          <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-rose-100 text-rose-700 border border-rose-300">
                            {t('전량반품')}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex justify-end gap-1.5">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setInspectingShipment(s);
                            setScannedItems({});
                            setLastScannedCode('');
                            setScanStatusMessage({ text: '바코드 스캐너가 활성화되었습니다.', type: 'idle' });
                            setIsScannerOpen(true);
                          }}
                          className="px-2.5 py-1.5 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/30 hover:bg-blue-600 hover:text-white dark:hover:bg-blue-600 text-blue-700 dark:text-blue-300 text-xs font-bold transition-all flex items-center gap-1 shadow-sm"
                          title="스마트폰/웹캠 바코드 출하 검수"
                        >
                          <Scan className="w-3.5 h-3.5" /> 검수
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeliveryNoteShipment(s);
                          }}
                          className="px-2.5 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800 hover:bg-neutral-900 hover:text-white dark:hover:bg-neutral-100 dark:hover:text-black text-xs font-bold transition-all shadow-sm"
                        >
                          명세표
                        </button>
                        {canWriteSales && (s.status === 'SHIPPED' || s.status === 'PARTIAL_SHIPPED'
                          || currentStatus === 'SHIPPED' || currentStatus === 'PARTIAL_SHIPPED')
                          && Boolean(s.sales_order_id) && (s as ShipmentWithReturn).return_status !== 'FULL'
                          && (s as ShipmentWithReturn).supply_amount !== undefined && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setReturnShipment(s);
                            }}
                            className={RETURN_BTN_CLS}
                          >
                            {t('반품')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* 스마트폰/웹캠 실시간 바코드 출하 검수 모달 */}
      {isScannerOpen && inspectingShipment && (
        <ModalPortal>
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-[32px] border border-neutral-200 dark:border-slate-800 p-6 md:p-8 max-w-2xl w-full shadow-2xl relative">
            <div className="flex justify-between items-center mb-4 pb-3 border-b border-neutral-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-blue-100 dark:bg-blue-950/60 rounded-xl text-blue-600">
                  <Scan className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base">바코드·QR 실시간 출하 검수기</h3>
                  <p className="text-xs text-neutral-500 font-mono">
                    송장: {inspectingShipment.shipment_no || inspectingShipment.id} ({inspectingShipment.client_name || '거래처'})
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsScannerOpen(false)}
                className="p-2 text-neutral-400 hover:text-black dark:hover:text-white rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Video Camera Viewfinder */}
            <div className="relative w-full h-56 bg-black rounded-2xl overflow-hidden mb-4 border border-neutral-200 dark:border-neutral-700 flex items-center justify-center">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 border-2 border-dashed border-blue-500/60 rounded-2xl pointer-events-none flex items-center justify-center">
                <div className="w-48 h-28 border-2 border-emerald-400 rounded-lg animate-pulse"></div>
              </div>
              <div className="absolute bottom-2 left-2 right-2 bg-black/60 backdrop-blur-sm text-white text-[11px] px-3 py-1.5 rounded-lg flex justify-between items-center">
                <span className="flex items-center gap-1"><Camera className="w-3.5 h-3.5 text-blue-400" /> 카메라 스캐너 작동중</span>
                <span className="text-emerald-400 font-mono">Audio Beep ON</span>
              </div>
            </div>

            {/* Barcode Quick Input / Scanner Input */}
            <div className="mb-4">
              <label className="block text-xs font-bold text-neutral-500 mb-1">
                바코드 스캐너 리더기 입력 / 시뮬레이터 테스트
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="바코드 번호 또는 품목명 입력 후 Enter..."
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && e.currentTarget.value) {
                      handleSimulateScan(e.currentTarget.value);
                      e.currentTarget.value = '';
                    }
                  }}
                  className="flex-1 px-4 py-2 rounded-xl border border-neutral-200 dark:border-slate-800 bg-neutral-50 dark:bg-slate-800 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={() => {
                    const firstItem = inspectingShipment.items?.[0];
                    if (firstItem) handleSimulateScan(firstItem.item_id || firstItem.item_name);
                  }}
                  className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold"
                >
                  자동인식 테스트
                </button>
              </div>
            </div>

            {/* Status Message Alert */}
            <div className={`p-3 rounded-xl text-xs font-bold mb-4 flex items-center gap-2 ${
              scanStatusMessage.type === 'success' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300' :
              scanStatusMessage.type === 'error' ? 'bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-300' :
              'bg-neutral-100 text-neutral-600 dark:bg-slate-800 dark:text-neutral-300'
            }`}>
              {scanStatusMessage.type === 'success' ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> :
               scanStatusMessage.type === 'error' ? <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" /> :
               <Volume2 className="w-4 h-4 text-blue-600 shrink-0" />}
              <span>{scanStatusMessage.text}</span>
            </div>

            {/* Items Checklist Table */}
            <div className="border border-neutral-200 dark:border-slate-800 rounded-2xl overflow-hidden mb-6">
              <table className="w-full text-xs text-left">
                <thead className="bg-neutral-50 dark:bg-slate-800/60 font-bold border-b border-neutral-200 dark:border-slate-800">
                  <tr>
                    <th className="p-2.5">품목명</th>
                    <th className="p-2.5 text-center">출하 수량</th>
                    <th className="p-2.5 text-center">스캔 검수 수량</th>
                    <th className="p-2.5 text-center">검수 상태</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-slate-800">
                  {(inspectingShipment.items || []).map((it: any, idx: number) => {
                    const targetQty = Number(it.qty) || Number(it.quantity) || 1;
                    const scannedQty = scannedItems[it.item_id] || 0;
                    const isDone = scannedQty >= targetQty;
                    return (
                      <tr key={idx} className={isDone ? 'bg-emerald-50/40 dark:bg-emerald-950/20' : ''}>
                        <td className="p-2.5 font-semibold">
                          {it.item_name} <span className="text-neutral-400 font-mono text-[10px]">({it.item_id || it.spec})</span>
                        </td>
                        <td className="p-2.5 text-center font-mono font-bold">{targetQty}개</td>
                        <td className="p-2.5 text-center font-mono font-bold text-blue-600">{scannedQty}개</td>
                        <td className="p-2.5 text-center">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            isDone ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' :
                            scannedQty > 0 ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300' :
                            'bg-neutral-100 text-neutral-500 dark:bg-slate-800 dark:text-neutral-400'
                          }`}>
                            {isDone ? '검수 완료 ✓' : scannedQty > 0 ? '검수 중' : '미검수'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-2">
              <button
                onClick={() => setIsScannerOpen(false)}
                className="px-5 py-2.5 rounded-xl border border-neutral-200 dark:border-slate-800 font-bold text-xs"
              >
                닫기
              </button>
              <button
                onClick={() => {
                  toast.success("출하 검수 승인이 완료되었습니다!");
                  setIsScannerOpen(false);
                }}
                className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md"
              >
                검수 완료 및 패킹 확정
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* 배송 상태 추적 모달 */}
      {selectedShipment && (
        <ModalPortal>
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white/80 dark:bg-slate-900/80 rounded-[32px] border border-white/20 shadow-2xl w-full max-w-2xl relative overflow-hidden">
            <button
              className="absolute top-4 right-4 p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full z-50 cursor-pointer"
              onClick={() => setSelectedShipment(null)}
            >
              <X className="w-5 h-5 text-slate-400" />
            </button>
            <ShipmentTracker
              shipmentId={selectedShipment.invoice_no || selectedShipment.tracking_number || selectedShipment.id}
              statusHistory={selectedShipment.status_history || []}
            />
            <div className="p-4 border-t border-slate-100 dark:border-slate-800 max-h-60 overflow-y-auto">
              <SalesReturnHistory shipmentId={selectedShipment.id} />
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* A4 표준 거래명세서 (Delivery Note) 인쇄 모달 */}
      {deliveryNoteShipment && (
        <ModalPortal>
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto print:p-0 print:bg-white">
          <div className="bg-white text-black w-full max-w-4xl rounded-3xl p-8 shadow-2xl relative print:w-full print:max-w-none print:shadow-none print:p-0">
            {/* Modal Controls (Hidden in Print) */}
            <div className="flex justify-between items-center mb-6 pb-4 border-b border-neutral-200 print:hidden">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-blue-600" />
                <h3 className="font-bold text-lg">거래명세표 (A4) 출력 미리보기</h3>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleExportDeliveryNotePdf}
                  disabled={isExportingPdf}
                  className="bg-neutral-800 hover:bg-neutral-900 disabled:opacity-50 text-white font-bold px-4 py-2 rounded-xl text-sm flex items-center gap-1.5 shadow-md"
                >
                  <Download className="w-4 h-4" />
                  <span>{isExportingPdf ? t('PDF 저장중...') : t('PDF 저장')}</span>
                </button>
                <button
                  onClick={() => window.print()}
                  className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-4 py-2 rounded-xl text-sm flex items-center gap-1.5 shadow-md"
                >
                  <Printer className="w-4 h-4" /> 출력하기 (Print)
                </button>
                <button
                  onClick={() => setDeliveryNoteShipment(null)}
                  className="p-2 text-neutral-400 hover:text-black rounded-xl"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>
            </div>

            {/* A4 Printable Document Body */}
            <div ref={deliveryNotePrintRef} className="doc-print border border-neutral-300 p-8 rounded-lg bg-white print:border-none print:p-0">
              <div className="text-center mb-8 border-b-2 border-black pb-4">
                <h1 className="text-3xl font-extrabold tracking-widest uppercase mb-1">거 래 명 세 표 (공급받는자 보관용)</h1>
                <p className="text-xs text-neutral-500 font-mono">
                  출하번호: {deliveryNoteShipment.shipment_no || deliveryNoteShipment.id} | 수주번호: {deliveryNoteShipment.sales_order_no || deliveryNoteShipment.order_number || '-'}
                </p>
              </div>

              {/* 2단 공급자 / 공급받는자 */}
              <div className="grid grid-cols-2 gap-6 mb-6 text-xs">
                <div className="border border-neutral-300 p-3 rounded">
                  <h4 className="font-bold border-b border-neutral-200 pb-1 mb-2 text-blue-900">공급받는자 (고객)</h4>
                  <p className="font-bold text-sm mb-1">{deliveryNoteShipment.client_name || '거래처 귀하'}</p>
                  <p>납품일자: {new Date(deliveryNoteShipment.shipped_at?.seconds ? deliveryNoteShipment.shipped_at.seconds * 1000 : Date.now()).toLocaleDateString(undefined, { timeZone: 'Asia/Seoul' })}</p>
                  <p>배송방법: {deliveryNoteShipment.carrier_name || deliveryNoteShipment.carrier || '직접배송/택배'}</p>
                  <p>운송장: {deliveryNoteShipment.tracking_number || deliveryNoteShipment.invoice_no || '-'}</p>
                </div>
                <DocumentCompanyHeader
                  appUser={appUser}
                  title={t('공급자 (당사)')}
                  showSeal={true}
                  extraChildren={
                    <>
                      <p>{t('출하 사업장')}: {deliveryNoteShipment.branch_id || '본사'}</p>
                      <p>{t('출하 창고')}: {deliveryNoteShipment.warehouse_id || '기본창고'}</p>
                    </>
                  }
                />
              </div>

              {/* 품목 리스트 */}
              <table className="w-full border-collapse border border-neutral-300 text-xs mb-6">
                <thead className="bg-neutral-100 border-b border-neutral-300 font-bold">
                  <tr>
                    <th className="border border-neutral-300 p-2 text-center w-10">No</th>
                    <th className="border border-neutral-300 p-2 text-left">품목명</th>
                    <th className="border border-neutral-300 p-2 text-left">규격 / 사양</th>
                    <th className="border border-neutral-300 p-2 text-right w-16">수량</th>
                    <th className="border border-neutral-300 p-2 text-right w-24">단가</th>
                    <th className="border border-neutral-300 p-2 text-right w-28">공급가액</th>
                  </tr>
                </thead>
                <tbody>
                  {(deliveryNoteShipment.items || []).map((it: any, idx: number) => {
                    const q = Number(it.qty) || Number(it.quantity) || 1;
                    const p = Number(it.unit_price) || Number(it.price) || 0;
                    const tot = q * p;
                    return (
                      <tr key={idx}>
                        <td className="border border-neutral-300 p-2 text-center">{idx + 1}</td>
                        <td className="border border-neutral-300 p-2 font-bold">{it.item_name}</td>
                        <td className="border border-neutral-300 p-2 text-neutral-600">{it.spec || '-'}</td>
                        <td className="border border-neutral-300 p-2 text-right">{q.toLocaleString()}</td>
                        <td className="border border-neutral-300 p-2 text-right font-mono">{p.toLocaleString()}</td>
                        <td className="border border-neutral-300 p-2 text-right font-mono">{tot.toLocaleString()}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="bg-neutral-50 font-bold">
                  <tr>
                    <td colSpan={4} className="border border-neutral-300 p-2 text-center">합 계 금 액</td>
                    <td colSpan={2} className="border border-neutral-300 p-2 text-right text-base text-blue-900 font-mono">
                      ₩ {(deliveryNoteShipment.total_amount || 0).toLocaleString()} 원
                    </td>
                  </tr>
                </tfoot>
              </table>

              <div className="border border-neutral-300 p-3 rounded text-xs text-neutral-700 flex justify-between items-center">
                <span>* 위 물품을 정히 영수(인수)합니다.</span>
                <span className="font-bold">인수인(서명): _____________________ (인)</span>
              </div>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {returnShipment && (
        <SalesReturnModal
          shipment={returnShipment}
          onClose={() => setReturnShipment(null)}
          onSuccess={() => {
            setReturnShipment(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

