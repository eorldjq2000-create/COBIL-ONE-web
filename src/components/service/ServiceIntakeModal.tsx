'use client';

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import ModalPortal from '@/components/common/ModalPortal';
import WarrantyBadge from './WarrantyBadge';
import { ServiceMode, WarrantyStatus } from '@/lib/service/types';
import { v2AuthFetch } from '@/lib/v2/authFetch';

interface ServiceIntakeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: any) => Promise<void>;
}

export default function ServiceIntakeModal({ isOpen, onClose, onSubmit }: ServiceIntakeModalProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [clientId, setClientId] = useState('');
  const [clientName, setClientName] = useState('');
  const [itemId, setItemId] = useState('');
  const [itemName, setItemName] = useState('');
  const [serial, setSerial] = useState('');
  const [symptom, setSymptom] = useState('');
  const [mode, setMode] = useState<ServiceMode>('CARRY_IN');
  const [photoUrl, setPhotoUrl] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [warrantyStatus, setWarrantyStatus] = useState<WarrantyStatus>('UNKNOWN');
  const [checkingSerial, setCheckingSerial] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleCheckSerial = async () => {
    if (!serial.trim() && !itemId.trim()) return;
    setCheckingSerial(true);
    try {
      const params = new URLSearchParams();
      if (itemId.trim()) params.set('item_id', itemId.trim());
      if (clientId.trim()) params.set('party_id', clientId.trim());
      const query = params.toString() ? `?${params.toString()}` : '';
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (appUser?.company_code) headers['x-company-id'] = appUser.company_code;
      const res = await v2AuthFetch(`/api/v2/r/warranty-contracts${query}`, { headers });
      if (res.ok) {
        const data = await res.json();
        const rows = Array.isArray(data.rows) ? data.rows : [];
        const active = rows.some((r: any) => r.status === 'ACTIVE');
        setWarrantyStatus(active ? 'IN' : rows.length > 0 ? 'OUT' : 'OUT');
      } else {
        setWarrantyStatus('UNKNOWN');
      }
    } catch {
      setWarrantyStatus('UNKNOWN');
    } finally {
      setCheckingSerial(false);
    }
  };

  const handleAddPhoto = () => {
    if (photoUrl.trim()) {
      setPhotos([...photos, photoUrl.trim()]);
      setPhotoUrl('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId.trim() || !itemId.trim() || !symptom.trim()) return;

    setSubmitting(true);
    try {
      await onSubmit({
        client_id: clientId.trim(),
        client_name: clientName.trim() || undefined,
        item_id: itemId.trim(),
        item_name: itemName.trim() || undefined,
        serial: serial.trim() || undefined,
        symptom: symptom.trim(),
        mode,
        photos,
        warranty: warrantyStatus,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="bg-white rounded-lg shadow-xl w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto">
          <div className="flex justify-between items-center mb-4 pb-2 border-b">
            <h2 className="text-lg font-bold text-slate-900">{t('신규 AS 접수')}</h2>
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600 text-lg">✕</button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t('거래처 ID')}</label>
                <input required value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder={t('거래처 ID 입력')} className="w-full border rounded px-3 py-1.5" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t('거래처명')}</label>
                <input value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder={t('거래처명 입력')} className="w-full border rounded px-3 py-1.5" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t('품목 ID')}</label>
                <input required value={itemId} onChange={(e) => setItemId(e.target.value)} placeholder={t('품목 ID 입력')} className="w-full border rounded px-3 py-1.5" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t('품목명')}</label>
                <input value={itemName} onChange={(e) => setItemName(e.target.value)} placeholder={t('품목명 입력')} className="w-full border rounded px-3 py-1.5" />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-slate-700">{t('시리얼 번호')}</label>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-slate-500">{t('판정')}:</span>
                  <WarrantyBadge status={warrantyStatus} />
                </div>
              </div>
              <div className="flex gap-2">
                <input value={serial} onChange={(e) => setSerial(e.target.value)} placeholder={t('시리얼 번호 입력 또는 스캔')} className="flex-1 border rounded px-3 py-1.5" />
                <button type="button" onClick={handleCheckSerial} disabled={checkingSerial || !serial.trim()} className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-xs">
                  {checkingSerial ? t('확인 중...') : t('보증 조회')}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t('서비스 방식')}</label>
              <div className="flex gap-4">
                <label className="inline-flex items-center text-xs">
                  <input type="radio" checked={mode === 'CARRY_IN'} onChange={() => setMode('CARRY_IN')} className="mr-1.5" />
                  {t('입고 수리')}
                </label>
                <label className="inline-flex items-center text-xs">
                  <input type="radio" checked={mode === 'VISIT'} onChange={() => setMode('VISIT')} className="mr-1.5" />
                  {t('방문 수리')}
                </label>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t('고장 증상')}</label>
              <textarea required value={symptom} onChange={(e) => setSymptom(e.target.value)} rows={3} placeholder={t('고객 고장 증상 상세 기술')} className="w-full border rounded px-3 py-2 text-xs" />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t('사진 첨부')}</label>
              <div className="flex gap-2 mb-2">
                <input value={photoUrl} onChange={(e) => setPhotoUrl(e.target.value)} placeholder={t('사진 URL 입력')} className="flex-1 border rounded px-3 py-1.5 text-xs" />
                <button type="button" onClick={handleAddPhoto} className="px-3 py-1 bg-slate-100 rounded text-xs">{t('추가')}</button>
              </div>
              {photos.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {photos.map((p, idx) => (
                    <span key={idx} className="text-xs bg-slate-100 px-2 py-0.5 rounded text-slate-600 truncate max-w-[200px]">{p}</span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t">
              <button type="button" onClick={onClose} className="px-4 py-2 border rounded text-slate-600 hover:bg-slate-50">{t('취소')}</button>
              <button type="submit" disabled={submitting} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded font-medium">
                {submitting ? t('저장 중...') : t('접수 등록')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
