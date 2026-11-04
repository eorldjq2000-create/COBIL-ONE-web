'use client';

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import ServiceStatusBadge from './ServiceStatusBadge';
import WarrantyBadge from './WarrantyBadge';
import { ServiceTicket } from '@/lib/service/types';
import { formatWon, formatDateTime } from './formatters';

interface ServiceDetailModalProps {
  ticket: ServiceTicket | null;
  isOpen: boolean;
  onClose: () => void;
  onAssign: (ticketId: string, assigneeUid: string, assigneeName: string) => Promise<void>;
  onAddPart: (ticketId: string, warehouseId: string, part: { item_id: string; item_name: string; qty: number; unit_price: number }) => Promise<void>;
  onComplete: (ticketId: string, laborMinutes: number, laborRate: number) => Promise<void>;
  onCharge: (ticketId: string) => Promise<void>;
}

export default function ServiceDetailModal({
  ticket, isOpen, onClose, onAssign, onAddPart, onComplete, onCharge,
}: ServiceDetailModalProps) {
  const { t } = useLanguage();
  const [assigneeUid, setAssigneeUid] = useState('');
  const [assigneeName, setAssigneeName] = useState('');
  const [whId, setWhId] = useState('WH-MAIN');
  const [partId, setPartId] = useState('');
  const [partName, setPartName] = useState('');
  const [partQty, setPartQty] = useState(1);
  const [partPrice, setPartPrice] = useState(0);
  const [laborMin, setLaborMin] = useState(60);
  const [laborRate, setLaborRate] = useState(40000);
  const [busy, setBusy] = useState(false);

  if (!isOpen || !ticket) return null;

  const handleAssign = async () => {
    if (!assigneeUid.trim()) return;
    setBusy(true);
    try { await onAssign(ticket.id, assigneeUid.trim(), assigneeName.trim() || assigneeUid.trim()); }
    finally { setBusy(false); }
  };

  const handleAddPart = async () => {
    if (!partId.trim()) return;
    setBusy(true);
    try {
      await onAddPart(ticket.id, whId.trim(), { item_id: partId.trim(), item_name: partName.trim(), qty: Number(partQty) || 1, unit_price: Number(partPrice) || 0 });
      setPartId(''); setPartName(''); setPartQty(1); setPartPrice(0);
    } finally { setBusy(false); }
  };

  const handleComplete = async () => {
    setBusy(true);
    try { await onComplete(ticket.id, Number(laborMin) || 0, Number(laborRate) || 0); }
    finally { setBusy(false); }
  };

  const handleCharge = async () => {
    setBusy(true);
    try { await onCharge(ticket.id); }
    finally { setBusy(false); }
  };

  return (
    <ModalPortal>
      <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl p-6 max-h-[90vh] overflow-y-auto text-sm">
          <div className="flex justify-between items-start mb-4 pb-3 border-b">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="font-mono text-base font-bold text-slate-900">{ticket.no}</span>
                <ServiceStatusBadge status={ticket.status} />
                <WarrantyBadge status={ticket.warranty} />
                {ticket.is_recurrent && (
                  <span className="px-1.5 py-0.5 rounded text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">{t('재발')}</span>
                )}
              </div>
              <div className="text-xs text-slate-500">{t('접수일시')}: {formatDateTime(ticket.created_at)}</div>
            </div>
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600 text-lg">✕</button>
          </div>

          <div className="grid grid-cols-2 gap-4 mb-4 bg-slate-50 p-3 rounded text-xs">
            <div><span className="text-slate-500">{t('거래처')}:</span> <span className="font-medium text-slate-800">{ticket.client_name || ticket.client_id}</span></div>
            <div><span className="text-slate-500">{t('품목')}:</span> <span className="font-medium text-slate-800">{ticket.item_name || ticket.item_id}</span></div>
            <div><span className="text-slate-500">{t('시리얼')}:</span> <span className="font-mono font-medium text-slate-800">{ticket.serial || '-'}</span></div>
            <div><span className="text-slate-500">{t('담당자')}:</span> <span className="font-medium text-slate-800">{ticket.assignee_name || ticket.assignee_uid || t('미배정')}</span></div>
          </div>

          <div className="mb-4">
            <h4 className="text-xs font-semibold text-slate-700 mb-1">{t('고장 증상')}</h4>
            <div className="p-2.5 bg-slate-100 rounded text-slate-800 text-xs whitespace-pre-wrap">{ticket.symptom}</div>
          </div>

          {ticket.status === 'RECEIVED' && (
            <div className="p-3 border rounded bg-indigo-50/50 mb-4 space-y-2">
              <h4 className="text-xs font-bold text-indigo-900">{t('기사 배정')}</h4>
              <div className="flex gap-2">
                <input value={assigneeUid} onChange={(e) => setAssigneeUid(e.target.value)} placeholder={t('기사 UID')} className="border rounded px-2.5 py-1 text-xs w-1/3" />
                <input value={assigneeName} onChange={(e) => setAssigneeName(e.target.value)} placeholder={t('기사명')} className="border rounded px-2.5 py-1 text-xs w-1/3" />
                <button type="button" onClick={handleAssign} disabled={busy || !assigneeUid.trim()} className="px-3 py-1 bg-indigo-600 text-white rounded text-xs font-medium">{t('배정 저장')}</button>
              </div>
            </div>
          )}

          <div className="mb-4">
            <h4 className="text-xs font-semibold text-slate-700 mb-2">{t('투입 부품 목록')}</h4>
            {ticket.parts?.length > 0 ? (
              <div className="border rounded divide-y text-xs mb-2">
                {ticket.parts.map((p, idx) => (
                  <div key={idx} className="p-2 flex justify-between items-center">
                    <div><span className="font-medium text-slate-800">{p.item_name || p.item_id}</span> <span className="text-slate-500">× {p.qty}</span></div>
                    <div className="font-mono text-slate-700">{formatWon(p.unit_price * p.qty)}</div>
                  </div>
                ))}
              </div>
            ) : <div className="text-xs text-slate-400 italic mb-2">{t('사용 부품 없음')}</div>}

            {(ticket.status === 'ASSIGNED' || ticket.status === 'IN_REPAIR') && (
              <div className="p-2.5 border rounded bg-slate-50 space-y-2 text-xs">
                <div className="font-semibold text-slate-700">{t('부품 추가 출고 (재고 자동 차감)')}</div>
                <div className="grid grid-cols-4 gap-2">
                  <input value={whId} onChange={(e) => setWhId(e.target.value)} placeholder={t('창고 ID')} className="border rounded px-2 py-1" />
                  <input value={partId} onChange={(e) => setPartId(e.target.value)} placeholder={t('부품 ID')} className="border rounded px-2 py-1" />
                  <input type="number" value={partQty} onChange={(e) => setPartQty(Number(e.target.value))} placeholder={t('수량')} className="border rounded px-2 py-1" />
                  <input type="number" value={partPrice} onChange={(e) => setPartPrice(Number(e.target.value))} placeholder={t('단가')} className="border rounded px-2 py-1" />
                </div>
                <button type="button" onClick={handleAddPart} disabled={busy || !partId.trim()} className="px-3 py-1 bg-slate-700 text-white rounded font-medium">{t('부품 출고 등록')}</button>
              </div>
            )}
          </div>

          {(ticket.status === 'ASSIGNED' || ticket.status === 'IN_REPAIR') && (
            <div className="p-3 border rounded bg-emerald-50/50 mb-4 space-y-2 text-xs">
              <h4 className="font-bold text-emerald-900">{t('수리 완료 등록')}</h4>
              <div className="flex items-center gap-3">
                <div><label className="text-slate-600 mr-1">{t('공임 시간(분)')}:</label><input type="number" value={laborMin} onChange={(e) => setLaborMin(Number(e.target.value))} className="border rounded px-2 py-1 w-20" /></div>
                <div><label className="text-slate-600 mr-1">{t('시간당 공임')}:</label><input type="number" value={laborRate} onChange={(e) => setLaborRate(Number(e.target.value))} className="border rounded px-2 py-1 w-24" /></div>
                <button type="button" onClick={handleComplete} disabled={busy} className="ml-auto px-4 py-1.5 bg-emerald-600 text-white rounded font-bold">{t('수리 완료')}</button>
              </div>
            </div>
          )}

          {ticket.status === 'DONE' && (
            <div className="p-3 border rounded bg-amber-50/50 mb-4 flex justify-between items-center text-xs">
              <div>
                <div className="font-bold text-amber-900">{t('유상 청구 및 종결')}</div>
                <div className="text-slate-600">{t('부품 + 공임 계산 후 매출/전표 생성')}</div>
              </div>
              <button type="button" onClick={handleCharge} disabled={busy} className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded font-bold">{t('청구 및 종결')}</button>
            </div>
          )}

          {ticket.status === 'CLOSED' && (
            <div className="p-3 border rounded bg-slate-100 text-xs flex justify-between items-center">
              <div><span className="text-slate-500">{t('청구 총액')}:</span> <span className="font-bold text-slate-900">{formatWon(ticket.charge_total)}</span></div>
              {ticket.invoice_ref && <div className="text-slate-500 font-mono">{t('전표')}: {ticket.invoice_ref}</div>}
            </div>
          )}
        </div>
      </div>
    </ModalPortal>
  );
}
