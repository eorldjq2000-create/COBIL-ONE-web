"use client";

import React, { useState } from 'react';
import { X, Plus, Edit2, Check, Ban, RotateCcw, MapPin } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import { useLocations } from './useLocations';
import { getErrorMessageByCode, previewNormalizedCode } from './locationManager.logic';
import type { LocationMaster } from '@/lib/inventory/locations/locationTypes';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  warehouseId: string;
  warehouseName?: string;
}

export default function LocationManagerModal({ isOpen, onClose, warehouseId, warehouseName }: Props) {
  const { t } = useLanguage();
  const { locations, loading, addLocation, editLocation, toggleLocationActive } = useLocations(isOpen ? warehouseId : null);

  const [code, setCode] = useState('');
  const [zone, setZone] = useState('');
  const [rack, setRack] = useState('');
  const [bin, setBin] = useState('');
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCode, setEditCode] = useState('');
  const [editZone, setEditZone] = useState('');
  const [editRack, setEditRack] = useState('');
  const [editBin, setEditBin] = useState('');
  const [editName, setEditName] = useState('');

  if (!isOpen) return null;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const preview = previewNormalizedCode(code);
    if (!preview.isValid) {
      toast.error(t('유효하지 않은 위치 코드 형식입니다'));
      return;
    }
    setSubmitting(true);
    const res = await addLocation({ code, zone, rack, bin, name });
    setSubmitting(false);
    if (!res.ok) {
      toast.error(getErrorMessageByCode(res.code || '', t));
      return;
    }
    toast.success(t('보관위치가 추가되었습니다'));
    setCode(''); setZone(''); setRack(''); setBin(''); setName('');
  };

  const startEdit = (loc: LocationMaster) => {
    setEditingId(loc.id);
    setEditCode(loc.code);
    setEditZone(loc.zone || '');
    setEditRack(loc.rack || '');
    setEditBin(loc.bin || '');
    setEditName(loc.name || '');
  };

  const handleSaveEdit = async (id: string) => {
    const preview = previewNormalizedCode(editCode);
    if (!preview.isValid) {
      toast.error(t('유효하지 않은 위치 코드 형식입니다'));
      return;
    }
    const res = await editLocation(id, { code: editCode, zone: editZone, rack: editRack, bin: editBin, name: editName });
    if (!res.ok) {
      toast.error(getErrorMessageByCode(res.code || '', t));
      return;
    }
    toast.success(t('보관위치가 수정되었습니다'));
    setEditingId(null);
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
        <div className="bg-white dark:bg-neutral-900 w-full max-w-4xl rounded-2xl shadow-xl flex flex-col max-h-[90vh] overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-200 dark:border-neutral-800">
            <div className="flex items-center gap-2">
              <MapPin className="w-5 h-5 text-blue-500" />
              <h2 className="text-lg font-bold text-neutral-900 dark:text-white">
                {t('보관위치 관리')} {warehouseName ? `(${warehouseName})` : ''}
              </h2>
            </div>
            <button onClick={onClose} className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full">
              <X className="w-5 h-5 text-neutral-500" />
            </button>
          </div>

          <div className="p-6 overflow-y-auto space-y-6">
            <form onSubmit={handleAdd} className="p-4 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl space-y-3">
              <div className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">{t('새 위치 추가')}</div>
              <div className="grid grid-cols-2 md:grid-cols-6 gap-2">
                <input value={code} onChange={e => setCode(e.target.value)} placeholder={t('위치 코드')} required className="px-3 py-2 text-sm border rounded-lg dark:bg-neutral-800 dark:border-neutral-700" />
                <input value={zone} onChange={e => setZone(e.target.value)} placeholder={t('구역')} className="px-3 py-2 text-sm border rounded-lg dark:bg-neutral-800 dark:border-neutral-700" />
                <input value={rack} onChange={e => setRack(e.target.value)} placeholder={t('랙')} className="px-3 py-2 text-sm border rounded-lg dark:bg-neutral-800 dark:border-neutral-700" />
                <input value={bin} onChange={e => setBin(e.target.value)} placeholder={t('칸')} className="px-3 py-2 text-sm border rounded-lg dark:bg-neutral-800 dark:border-neutral-700" />
                <input value={name} onChange={e => setName(e.target.value)} placeholder={t('위치명')} className="px-3 py-2 text-sm border rounded-lg dark:bg-neutral-800 dark:border-neutral-700" />
                <button type="submit" disabled={submitting} className="flex items-center justify-center gap-1 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50">
                  <Plus className="w-4 h-4" /> {t('추가')}
                </button>
              </div>
            </form>

            <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
                  <tr>
                    <th className="p-3">{t('위치 코드')}</th>
                    <th className="p-3">{t('구역')}</th>
                    <th className="p-3">{t('랙')}</th>
                    <th className="p-3">{t('칸')}</th>
                    <th className="p-3">{t('위치명')}</th>
                    <th className="p-3">{t('상태')}</th>
                    <th className="p-3 text-center">{t('작업')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                  {locations.length === 0 ? (
                    <tr><td colSpan={7} className="p-8 text-center text-neutral-400">{loading ? t('데이터 조회 중...') : t('등록된 보관위치가 없습니다')}</td></tr>
                  ) : locations.map(loc => editingId === loc.id ? (
                    <tr key={loc.id} className="bg-blue-50/50 dark:bg-blue-900/10">
                      <td className="p-2"><input value={editCode} onChange={e => setEditCode(e.target.value)} className="w-full p-1 border rounded text-xs dark:bg-neutral-800" /></td>
                      <td className="p-2"><input value={editZone} onChange={e => setEditZone(e.target.value)} className="w-full p-1 border rounded text-xs dark:bg-neutral-800" /></td>
                      <td className="p-2"><input value={editRack} onChange={e => setEditRack(e.target.value)} className="w-full p-1 border rounded text-xs dark:bg-neutral-800" /></td>
                      <td className="p-2"><input value={editBin} onChange={e => setEditBin(e.target.value)} className="w-full p-1 border rounded text-xs dark:bg-neutral-800" /></td>
                      <td className="p-2"><input value={editName} onChange={e => setEditName(e.target.value)} className="w-full p-1 border rounded text-xs dark:bg-neutral-800" /></td>
                      <td className="p-2 text-xs">{loc.is_active ? t('사용 중') : t('사용 중지')}</td>
                      <td className="p-2 text-center space-x-1">
                        <button onClick={() => handleSaveEdit(loc.id)} className="p-1 text-green-600 hover:bg-green-100 rounded" title={t('저장')}><Check className="w-4 h-4" /></button>
                        <button onClick={() => setEditingId(null)} className="p-1 text-neutral-500 hover:bg-neutral-100 rounded" title={t('취소')}><X className="w-4 h-4" /></button>
                      </td>
                    </tr>
                  ) : (
                    <tr key={loc.id} className={loc.is_active ? '' : 'opacity-50 bg-neutral-50 dark:bg-neutral-900/50'}>
                      <td className="p-3 font-mono font-medium">{loc.code}</td>
                      <td className="p-3">{loc.zone || '-'}</td>
                      <td className="p-3">{loc.rack || '-'}</td>
                      <td className="p-3">{loc.bin || '-'}</td>
                      <td className="p-3">{loc.name || '-'}</td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs ${loc.is_active ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : 'bg-neutral-200 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400'}`}>
                          {loc.is_active ? t('사용 중') : t('사용 중지')}
                        </span>
                      </td>
                      <td className="p-3 text-center space-x-1">
                        <button onClick={() => startEdit(loc)} className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded text-neutral-600 dark:text-neutral-300" title={t('수정')}><Edit2 className="w-4 h-4" /></button>
                        <button onClick={() => toggleLocationActive(loc.id, loc.is_active)} className={`p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded ${loc.is_active ? 'text-red-500' : 'text-green-600'}`} title={loc.is_active ? t('사용 중지') : t('재사용')}>
                          {loc.is_active ? <Ban className="w-4 h-4" /> : <RotateCcw className="w-4 h-4" />}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex justify-end px-6 py-3 border-t border-neutral-200 dark:border-neutral-800">
            <button onClick={onClose} className="px-4 py-2 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 rounded-lg text-sm font-medium hover:bg-neutral-200 dark:hover:bg-neutral-700">
              {t('닫기')}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
