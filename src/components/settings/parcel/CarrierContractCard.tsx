import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import {
  type Contract,
  canManageContractsUi,
  addableCarriers,
  summaryText,
  carrierLabel,
} from './carrierContract.logic';
import { useCarrierContracts } from './useCarrierContracts';
import { CarrierContractTable } from './CarrierContractTable';
import { CarrierContractForm } from './CarrierContractForm';

export interface CarrierContractCardProps {
  summary: {
    tracking_provider: 'taekbae' | 'sweettracker' | null;
    approved_contracts: number;
  } | null;
}

export function CarrierContractCard({ summary }: CarrierContractCardProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const canManage = canManageContractsUi(appUser);
  const { contracts, status, reload, save, update, deactivate, reactivate, check } =
    useCarrierContracts();

  const [modalState, setModalState] = useState<{ mode: 'create' | 'edit'; contract: Contract | null } | null>(null);
  const [deactivatingContract, setDeactivatingContract] = useState<Contract | null>(null);
  const [busyCode, setBusyCode] = useState<string | null>(null);

  const available = addableCarriers(contracts);
  const sumText = summaryText(summary, t);

  const handleDeactivateConfirm = async () => {
    if (!deactivatingContract) return;
    setBusyCode(deactivatingContract.carrier_code);
    try {
      await deactivate(deactivatingContract.carrier_code);
    } finally {
      setBusyCode(null);
      setDeactivatingContract(null);
    }
  };

  const handleReactivate = async (c: Contract) => {
    setBusyCode(c.carrier_code);
    try {
      await reactivate(c);
    } finally {
      setBusyCode(null);
    }
  };

  const handleCheck = async (c: Contract) => {
    setBusyCode(c.carrier_code);
    try {
      await check(c.carrier_code);
    } finally {
      setBusyCode(null);
    }
  };

  return (
    <div className="mt-6 p-5 border rounded-xl bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-zinc-100 dark:border-zinc-800">
        <div>
          <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">{t('택배 계약')}</h3>
          {sumText && <p className="text-xs text-zinc-500 mt-0.5">{sumText}</p>}
        </div>
        {canManage && available.length > 0 && (
          <button
            type="button"
            onClick={() => setModalState({ mode: 'create', contract: null })}
            className="min-h-[44px] px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white self-start sm:self-auto transition-colors"
          >
            {t('계약 추가')}
          </button>
        )}
      </div>

      {deactivatingContract && (
        <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 dark:bg-amber-950/40 dark:border-amber-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <p className="text-xs text-amber-800 dark:text-amber-200 font-medium">
            {t('{name} 계약을 해지합니다. 지난 발행 기록은 남습니다. 계속할까요?').replace(
              '{name}',
              carrierLabel(deactivatingContract.carrier_code, t)
            )}
          </p>
          <div className="flex items-center gap-2 self-end sm:self-auto">
            <button
              type="button"
              onClick={() => setDeactivatingContract(null)}
              className="min-h-[44px] px-3 py-1.5 text-xs font-medium rounded-md border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300"
            >
              {t('취소')}
            </button>
            <button
              type="button"
              onClick={handleDeactivateConfirm}
              className="min-h-[44px] px-3 py-1.5 text-xs font-medium rounded-md bg-red-600 hover:bg-red-700 text-white"
            >
              {t('해지')}
            </button>
          </div>
        </div>
      )}

      {status === 'loading' && (
        <div className="space-y-2 py-2">
          <div className="h-8 bg-zinc-100 dark:bg-zinc-800 rounded animate-pulse" />
          <div className="h-8 bg-zinc-100 dark:bg-zinc-800 rounded animate-pulse" />
        </div>
      )}

      {status === 'error' && (
        <div className="py-6 text-center space-y-2">
          <p className="text-xs text-rose-600 dark:text-rose-400">{t('계약 목록을 불러오지 못했습니다')}</p>
          <button
            type="button"
            onClick={reload}
            className="min-h-[44px] px-3 py-1.5 text-xs font-medium rounded-md border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300"
          >
            {t('다시 시도')}
          </button>
        </div>
      )}

      {status === 'ready' && contracts.length === 0 && (
        <div className="py-8 text-center space-y-3">
          <p className="text-xs text-zinc-500 max-w-sm mx-auto">
            {t('등록된 택배 계약이 없습니다. 계약이 없어도 송장번호 직접 입력은 됩니다.')}
          </p>
          {canManage && available.length > 0 && (
            <button
              type="button"
              onClick={() => setModalState({ mode: 'create', contract: null })}
              className="min-h-[44px] px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
            >
              {t('계약 추가')}
            </button>
          )}
        </div>
      )}

      {status === 'ready' && contracts.length > 0 && (
        <CarrierContractTable
          contracts={contracts}
          canManage={canManage}
          busyCode={busyCode}
          t={t}
          onEdit={(c) => setModalState({ mode: 'edit', contract: c })}
          onDeactivate={(c) => setDeactivatingContract(c)}
          onReactivate={handleReactivate}
          onCheck={handleCheck}
        />
      )}

      {modalState && (
        <CarrierContractForm
          mode={modalState.mode}
          contract={modalState.contract}
          availableCarriers={available}
          t={t}
          onSubmit={modalState.mode === 'create' ? save : (f) => update(f, modalState.contract!)}
          onClose={() => setModalState(null)}
        />
      )}
    </div>
  );
}
