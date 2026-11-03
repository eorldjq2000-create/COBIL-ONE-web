import React from 'react';
import { X } from 'lucide-react';
import { ShipmentTracker } from '@/components/dashboard/ShipmentTracker';
import ModalPortal from '@/components/common/ModalPortal';
import { Shipment } from './types';
import { SalesReturnHistory } from './SalesReturnHistory';

/** 배송 상태 추적 + 반품 이력 모달 */
interface Props {
  selectedShipment: Shipment;
  onClose: () => void;
}

export function ShipmentTrackerModal({ selectedShipment, onClose }: Props) {
  return (
        <ModalPortal>
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white/80 dark:bg-slate-900/80 rounded-[32px] border border-white/20 shadow-2xl w-full max-w-2xl relative overflow-hidden">
            <button
              className="absolute top-4 right-4 p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full z-50 cursor-pointer"
              onClick={onClose}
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
  );
}
