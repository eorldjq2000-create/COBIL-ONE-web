import React from 'react';
import {
  type Contract,
  carrierLabel,
  issuerLabel,
  statusBadge,
  checkedAtLabel,
} from './carrierContract.logic';

export interface CarrierContractTableProps {
  contracts: Contract[];
  canManage: boolean;
  busyCode: string | null;
  t: (key: string) => string;
  onEdit: (c: Contract) => void;
  onDeactivate: (c: Contract) => void;
  onReactivate: (c: Contract) => void;
  onCheck: (c: Contract) => void;
}

export function CarrierContractTable({
  contracts,
  canManage,
  busyCode,
  t,
  onEdit,
  onDeactivate,
  onReactivate,
  onCheck,
}: CarrierContractTableProps) {
  const renderActions = (c: Contract) => {
    if (!canManage) return null;
    const isBusy = busyCode === c.carrier_code;
    const btnCls = 'min-h-[44px] px-3 py-2 text-xs font-medium rounded-md border disabled:opacity-50 transition-colors';
    if (!c.active) {
      return (
        <button
          type="button"
          disabled={isBusy}
          onClick={() => onReactivate(c)}
          className={`${btnCls} border-blue-600 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30`}
        >
          {t('다시 켜기')}
        </button>
      );
    }
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {(c.approval === 'PENDING' || c.approval === 'REJECTED') && (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onCheck(c)}
            className={`${btnCls} border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200`}
          >
            {t('승인 상태 확인')}
          </button>
        )}
        <button
          type="button"
          disabled={isBusy}
          onClick={() => onEdit(c)}
          className={`${btnCls} border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200`}
        >
          {t('수정')}
        </button>
        <button
          type="button"
          disabled={isBusy}
          onClick={() => onDeactivate(c)}
          className={`${btnCls} border-red-300 dark:border-red-800 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20`}
        >
          {t('해지')}
        </button>
      </div>
    );
  };

  const getBadgeStyle = (kind: string) => {
    switch (kind) {
      case 'APPROVED':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800';
      case 'PENDING':
        return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800';
      case 'REJECTED':
        return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800';
      default:
        return 'bg-zinc-100 text-zinc-600 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700';
    }
  };

  return (
    <div className="w-full">
      <div className="sm:hidden space-y-3">
        {contracts.map((c) => {
          const badge = statusBadge(c, t);
          return (
            <div key={c.carrier_code} className="p-3 border rounded-lg bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100">{carrierLabel(c.carrier_code, t)}</span>
                  <span className="ml-2 text-xs text-zinc-500">{issuerLabel(c.issuer, t)}</span>
                </div>
                <span className={`inline-flex px-2 py-0.5 text-[11px] font-medium rounded border ${getBadgeStyle(badge.kind)}`}>
                  {badge.label}
                </span>
              </div>
              <div className="text-xs text-zinc-600 dark:text-zinc-400">
                <div><span className="text-zinc-400 dark:text-zinc-500">{t('계약코드')}: </span>{c.contract_code}</div>
                <div><span className="text-zinc-400 dark:text-zinc-500">{t('보내는 곳')}: </span>{c.sender.name}</div>
                {badge.detail && <div className="text-rose-600 dark:text-rose-400 mt-1">{badge.detail}</div>}
                <div className="text-[11px] text-zinc-400 mt-1">{checkedAtLabel(c.approval_checked_at, t)}</div>
              </div>
              {canManage && <div className="pt-1">{renderActions(c)}</div>}
            </div>
          );
        })}
      </div>

      <div className="overflow-x-auto"><table className="hidden sm:table w-full text-left text-sm divide-y divide-zinc-200 dark:divide-zinc-800">
        <thead className="bg-zinc-50/75 dark:bg-zinc-800/50 text-xs font-semibold text-zinc-600 dark:text-zinc-400">
          <tr>
            <th className="px-3 py-2.5">{t('택배사')}</th>
            <th className="px-3 py-2.5">{t('발행 방식')}</th>
            <th className="px-3 py-2.5">{t('계약코드')}</th>
            <th className="px-3 py-2.5">{t('보내는 곳')}</th>
            <th className="px-3 py-2.5">{t('상태')}</th>
            {canManage && <th className="px-3 py-2.5 text-right">{t('작업')}</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800 text-zinc-800 dark:text-zinc-200">
          {contracts.map((c) => {
            const badge = statusBadge(c, t);
            return (
              <tr key={c.carrier_code} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-800/40">
                <td className="px-3 py-3 font-medium text-zinc-900 dark:text-zinc-100">{carrierLabel(c.carrier_code, t)}</td>
                <td className="px-3 py-3 text-zinc-600 dark:text-zinc-400">{issuerLabel(c.issuer, t)}</td>
                <td className="px-3 py-3 font-mono text-xs">{c.contract_code}</td>
                <td className="px-3 py-3 text-zinc-600 dark:text-zinc-400">{c.sender.name}</td>
                <td className="px-3 py-3">
                  <div className="space-y-1">
                    <span className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded border ${getBadgeStyle(badge.kind)}`}>
                      {badge.label}
                    </span>
                    {badge.detail && <div className="text-xs text-rose-600 dark:text-rose-400">{badge.detail}</div>}
                    <div className="text-[11px] text-zinc-400">{checkedAtLabel(c.approval_checked_at, t)}</div>
                  </div>
                </td>
                {canManage && <td className="px-3 py-3 text-right">{renderActions(c)}</td>}
              </tr>
            );
          })}
        </tbody>
      </table></div>
    </div>
  );
}
