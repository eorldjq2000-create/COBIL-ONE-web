"use client";

import React from 'react';
import type { ModuleId } from '@/lib/billing/seatTypes';
import { StaffUser } from '@/hooks/useStaffManagement';
import { useLanguage } from '@/contexts/LanguageContext';

export interface StaffModuleCellsProps {
  user: StaffUser;
  subscribedModules: ModuleId[];
  assignedModules?: ModuleId[];
  canEdit: boolean;
  onToggle: (modId: ModuleId) => void;
  isModuleFull?: (modId: ModuleId) => boolean;
}

export function StaffModuleCells({
  user,
  subscribedModules,
  assignedModules,
  canEdit,
  onToggle,
  isModuleFull,
}: StaffModuleCellsProps) {
  const { t } = useLanguage();
  const rawAccess = (user as { moduleAccess?: ModuleId[] }).moduleAccess;
  const isDefaultAll = !Array.isArray(rawAccess);

  const currentAccess = assignedModules || (isDefaultAll ? subscribedModules : (rawAccess || []));

  return (
    <>
      {subscribedModules.map((modId) => {
        const isChecked = currentAccess.includes(modId);
        const isFull = isModuleFull ? isModuleFull(modId) : false;
        const isDisabled = !canEdit || (!isChecked && isFull);

        return (
          <td key={modId} className="py-3 px-3 text-center">
            <div className="inline-flex flex-col items-center justify-center gap-0.5">
              <input
                type="checkbox"
                checked={isChecked}
                disabled={isDisabled}
                onChange={() => onToggle(modId)}
                aria-label={`${user.user_name || user.email} - ${modId}`}
                className="w-4 h-4 text-blue-600 rounded border-gray-300 dark:border-neutral-700 dark:bg-neutral-800 focus:ring-blue-500 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
              />
              {isDefaultAll && isChecked && (
                <span className="text-[10px] text-neutral-400 dark:text-neutral-500 scale-90">
                  {t('전체(기본)')}
                </span>
              )}
            </div>
          </td>
        );
      })}
    </>
  );
}

export default StaffModuleCells;
