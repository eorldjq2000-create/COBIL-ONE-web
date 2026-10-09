'use client';

import React, { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { doc, getDoc, updateDoc, increment } from 'firebase/firestore';
import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';
import { hasPermission } from '@/utils/permissions';
import { Package, Edit2, Check, X } from 'lucide-react';

interface WarehouseCapacityFieldProps {
  listId: string;
  appUser: any;
}

export default function WarehouseCapacityField({ listId, appUser }: WarehouseCapacityFieldProps) {
  const { t } = useLanguage();
  const [capacity, setCapacity] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [inputVal, setInputVal] = useState<string>('');
  const [saving, setSaving] = useState(false);

  const company_code = appUser?.company_code;
  const canManage = hasPermission(appUser, 'canManageWarehouse');

  useEffect(() => {
    let active = true;
    if (!company_code || !listId || !db) return;

    (async () => {
      try {
        const ref = doc(db, 'Companies', company_code, 'Inventory_Lists', listId);
        const snap = await getDoc(ref);
        if (active && snap.exists()) {
          const val = snap.data()?.capacity_pallets;
          const num = typeof val === 'number' && val >= 0 ? val : null;
          setCapacity(num);
          setInputVal(num !== null ? String(num) : '');
        }
      } catch (err) {
        console.error('[WarehouseCapacityField] fetch error:', err);
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [company_code, listId]);

  const handleSave = async () => {
    if (!company_code || !listId || !db) return;
    try {
      setSaving(true);
      const parsed = inputVal.trim() === '' ? null : Number(inputVal);
      if (parsed !== null && (!Number.isInteger(parsed) || parsed < 0)) {
        toast.error(t('0 이상의 정수를 입력해주세요.') || '0 이상의 정수를 입력해주세요.');
        return;
      }
      const ref = doc(db, 'Companies', company_code, 'Inventory_Lists', listId);
      await updateDoc(ref, {
        capacity_pallets: parsed,
        version: increment(1),
      });
      setCapacity(parsed);
      setEditing(false);
      toast.success(t('저장되었습니다.') || '저장되었습니다.');
    } catch (err: any) {
      toast.error(err?.message || (t('저장 실패') || '저장 실패'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return null;

  return (
    <div className="flex items-center gap-2 px-3 py-1.5 bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200 dark:border-neutral-700/80 rounded-xl text-xs">
      <Package className="w-3.5 h-3.5 text-neutral-500" />
      <span className="text-neutral-500 dark:text-neutral-400 font-medium">
        {t('warehouse.capacity.field') || '최대 파렛트 수'}:
      </span>

      {!editing ? (
        <div className="flex items-center gap-1.5">
          <span className="font-semibold text-neutral-800 dark:text-neutral-200">
            {capacity !== null
              ? `${new Intl.NumberFormat('ko-KR').format(capacity)} ${t('파렛트') || '파렛트'}`
              : t('미설정') || '미설정'}
          </span>
          {canManage && (
            <button
              type="button"
              onClick={() => {
                setInputVal(capacity !== null ? String(capacity) : '');
                setEditing(true);
              }}
              className="p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 transition"
              title={t('수정') || '수정'}
            >
              <Edit2 className="w-3 h-3" />
            </button>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-1">
          <input
            type="number"
            min="0"
            value={inputVal}
            onChange={(e) => setInputVal(e.target.value)}
            placeholder={t('미설정') || '미설정'}
            className="w-20 px-2 py-0.5 border border-neutral-300 dark:border-neutral-600 rounded bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="p-1 text-blue-600 hover:text-blue-700 disabled:opacity-50 transition"
            title={t('저장') || '저장'}
          >
            <Check className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => setEditing(false)}
            className="p-1 text-neutral-400 hover:text-neutral-600 transition"
            title={t('취소') || '취소'}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
